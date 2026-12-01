import { renderPhoto } from './render';
import type { RenderJob, RenderReply } from './photo-renderer';

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<RenderJob | Blob>) => void;
  postMessage: (reply: RenderReply, transfer?: Transferable[]) => void;
};
let source: Blob;
let preview: ImageBitmap | undefined;
let canvas = new OffscreenCanvas(1, 1);

scope.onmessage = async ({ data }) => {
  if (data instanceof Blob) {
    source = data;
    return;
  }
  let decoded: ImageBitmap | undefined;
  try {
    let input = !data.format ? preview : undefined;
    if (!input) {
      decoded = await createImageBitmap(source);
      if (data.format) input = decoded;
      else {
        const scale = Math.min(1, 1400 / Math.max(decoded.width, decoded.height));
        preview = input = await createImageBitmap(decoded, {
          resizeWidth: Math.max(1, Math.round(decoded.width * scale)),
          resizeHeight: Math.max(1, Math.round(decoded.height * scale)),
          resizeQuality: 'high',
        });
      }
    }
    if (data.format) canvas = new OffscreenCanvas(1, 1);
    renderPhoto(canvas, input, data.recipe, data.limit);
    if (data.format) {
      const image = await canvas.convertToBlob({ type: data.format, quality: 0.92 });
      scope.postMessage({ image });
    } else {
      const image = canvas.transferToImageBitmap();
      scope.postMessage({ image }, [image]);
    }
  } catch {
    scope.postMessage({ error: 'Could not process this photo.' });
  } finally {
    decoded?.close();
    if (data.format) { canvas.width = 1; canvas.height = 1; }
  }
};
