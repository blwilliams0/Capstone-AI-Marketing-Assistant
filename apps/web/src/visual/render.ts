import type { VisualRecipe } from '@the-pocket/shared';
import { gradePhoto } from './grade';

export const neutralRecipe: VisualRecipe = {
  exposure: 0, warmth: 0, contrast: 0, saturation: 0, highlights: 0, shadows: 0, sharpness: 0, crop: 'original',
};
export { practicePhotoPresets as presets } from '@the-pocket/shared';

const ratios = { square: 1, portrait: 4 / 5, landscape: 3 / 2, story: 9 / 16, wide: 16 / 9 };
const framing = new Set(['crop', 'rotation', 'presetVersionId', 'version', 'cropX', 'cropY', 'cropScale', 'customRatio', 'straighten']);
const clamp = (value: number) => Math.max(0, Math.min(255, value));

/** Crop rectangle in the coordinate space of the right-angle-rotated source. */
export function photoGeometry(width: number, height: number, recipe: VisualRecipe) {
  const rotation = recipe.rotation ?? 0;
  const sideways = rotation === 90 || rotation === 270;
  const naturalWidth = sideways ? height : width;
  const naturalHeight = sideways ? width : height;
  const ratio = recipe.crop === 'original' ? naturalWidth / naturalHeight
    : recipe.crop === 'custom' ? recipe.customRatio ?? 1 : ratios[recipe.crop];
  let sw = Math.min(naturalWidth, naturalHeight * ratio);
  let sh = Math.min(naturalHeight, naturalWidth / ratio);
  const angle = (recipe.straighten ?? 0) * Math.PI / 180;
  const cosine = Math.abs(Math.cos(angle));
  const sine = Math.abs(Math.sin(angle));
  const crop = (recipe.cropScale ?? 1) * Math.min(1, naturalWidth / (sw * cosine + sh * sine), naturalHeight / (sw * sine + sh * cosine));
  sw *= crop;
  sh *= crop;
  const panX = (recipe.cropX ?? 0) * Math.max(0, naturalWidth - sw * cosine - sh * sine) / 2;
  const panY = (recipe.cropY ?? 0) * Math.max(0, naturalHeight - sw * sine - sh * cosine) / 2;
  return { width: naturalWidth, height: naturalHeight, sw, sh, panX, panY, angle };
}

export function renderPhoto(canvas: HTMLCanvasElement | OffscreenCanvas, image: HTMLImageElement | ImageBitmap, recipe: VisualRecipe, limit: number) {
  const width = 'naturalWidth' in image ? image.naturalWidth : image.width;
  const height = 'naturalHeight' in image ? image.naturalHeight : image.height;
  const { sw, sh, panX, panY, angle } = photoGeometry(width, height, recipe);
  const rotation = recipe.rotation ?? 0;
  const scale = Math.min(1, limit / Math.max(sw, sh));
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser does not support canvas editing.');
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(canvas.width / sw, canvas.height / sh);
  if (angle) ctx.rotate(angle);
  if (panX || panY) ctx.translate(-panX, -panY);
  ctx.rotate(rotation * Math.PI / 180);
  ctx.drawImage(image, -width / 2, -height / 2);
  ctx.restore();
  if (Object.entries(recipe).every(([key, value]) => framing.has(key) || value === 0 || value === undefined)) return;
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (recipe.version === 2) {
    gradePhoto(frame, recipe);
    ctx.putImageData(frame, 0, 0);
    return;
  }
  const pixels = frame.data;
  const exposure = 2 ** recipe.exposure;
  const contrast = 1 + recipe.contrast * 0.65;
  const saturation = 1 + recipe.saturation * 0.75;
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index]!;
    const green = pixels[index + 1]!;
    const blue = pixels[index + 2]!;
    const luma = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    const light = luma / 255;
    const tone = 55 * (recipe.shadows * (1 - light) ** 3 + recipe.highlights * light ** 3);
    const value = (channel: number, warmth: number) =>
      clamp(((luma + (channel - luma) * saturation + warmth) * exposure - 128) * contrast + 128 + tone);
    pixels[index] = value(red, 22 * recipe.warmth);
    pixels[index + 1] = value(green, 4 * recipe.warmth);
    pixels[index + 2] = value(blue, -22 * recipe.warmth);
  }
  if (recipe.sharpness > 0 && frame.width > 2 && frame.height > 2) {
    const copy = pixels.slice();
    const row = frame.width * 4;
    for (let y = 1; y < frame.height - 1; y++) {
      for (let x = 1; x < frame.width - 1; x++) {
        const index = y * row + x * 4;
        for (let component = 0; component < 3; component++) {
          const pixel = index + component;
          const nearby = (copy[pixel - 4]! + copy[pixel + 4]! + copy[pixel - row]! + copy[pixel + row]!) / 4;
          pixels[pixel] = clamp(copy[pixel]! + (copy[pixel]! - nearby) * recipe.sharpness);
        }
      }
    }
  }
  ctx.putImageData(frame, 0, 0);
}
