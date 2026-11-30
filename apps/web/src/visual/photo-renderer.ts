import type { VisualRecipe } from '@the-pocket/shared';
import { renderPhoto } from './render';

export type PhotoFormat = 'image/png' | 'image/jpeg' | 'image/webp';
export type PhotoFrame = ImageBitmap | HTMLCanvasElement;
export interface RenderJob { recipe: VisualRecipe; limit: number; format?: PhotoFormat }
export type RenderReply = { image: ImageBitmap | Blob } | { error: string };
const canceled = () => new DOMException('Photo processing stopped.', 'AbortError');

export function closePhotoFrame(frame: PhotoFrame) {
  if ('close' in frame) frame.close();
  else { frame.width = 1; frame.height = 1; }
}

/** One source and at most one active render. Superseded jobs are skipped before processing. */
export function photoRenderer(source: Blob) {
  let worker: Worker | undefined;
  let reply: ((result: RenderReply) => void) | undefined;
  let tail: Promise<void> = Promise.resolve();
  let disposed = false;
  let url: string | undefined;
  let decode: Promise<HTMLImageElement> | undefined;
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
    try {
      worker = new Worker(new URL('./photo-render.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<RenderReply>) => reply?.(data);
      worker.onerror = (event) => {
        event.preventDefault();
        worker?.terminate();
        worker = undefined;
        reply?.({ error: 'Photo worker unavailable.' });
      };
      worker.postMessage(source);
    } catch { worker?.terminate(); worker = undefined; }
  }

  function check(signal?: AbortSignal) {
    if (disposed || signal?.aborted) throw canceled();
  }

  async function fallback(job: RenderJob, signal?: AbortSignal) {
    if (!decode) {
      const image = new Image();
      url = URL.createObjectURL(source);
      image.src = url;
      decode = image.decode().then(() => image);
    }
    const photo = await decode;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    check(signal);
    const canvas = document.createElement('canvas');
    renderPhoto(canvas, photo, job.recipe, Math.min(job.limit, job.format ? 1280 : 640));
    if (!job.format) return canvas;
    try {
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not export this photo.')), job.format, 0.92));
    } finally { closePhotoFrame(canvas); }
  }

  function enqueue(job: RenderJob, signal?: AbortSignal) {
    const result = tail.then(async () => {
      check(signal);
      let image: PhotoFrame | Blob;
      if (worker) {
        const response = await new Promise<RenderReply>((resolve) => {
          reply = resolve;
          worker!.postMessage(job);
        });
        reply = undefined;
        if ('image' in response) image = response.image;
        else {
          check(signal);
          if (worker) throw new Error(response.error);
          image = await fallback(job, signal);
        }
      } else image = await fallback(job, signal);
      if (disposed || signal?.aborted) {
        if (!(image instanceof Blob)) closePhotoFrame(image);
        throw canceled();
      }
      return image;
    });
    tail = result.then(() => {}, () => {});
    return result;
  }

  return {
    get boundedFallback() { return !worker; },
    frame: (recipe: VisualRecipe, limit: number, signal?: AbortSignal) =>
      enqueue({ recipe, limit }, signal) as Promise<PhotoFrame>,
    render: (recipe: VisualRecipe, limit: number, format: PhotoFormat, signal?: AbortSignal) =>
      enqueue({ recipe, limit, format }, signal) as Promise<Blob>,
    dispose() {
      disposed = true;
      worker?.terminate();
      reply?.({ error: 'Photo processing stopped.' });
      if (url) URL.revokeObjectURL(url);
      decode = undefined;
    },
  };
}
