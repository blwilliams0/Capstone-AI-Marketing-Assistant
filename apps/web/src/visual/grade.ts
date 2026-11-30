import type { VisualRecipe } from '@the-pocket/shared';

const unit = (value: number) => Math.max(0, Math.min(1, value));
const luma = (r: number, g: number, b: number) => r * .2126 + g * .7152 + b * .0722;
const smooth = (value: number) => { const x = unit(value); return x * x * (3 - 2 * x); };

/** Luminance curves are monotonic by construction. The legacy renderer remains separate. */
function toneCurve(recipe: VisualRecipe) {
  const points = [0, .25 + (recipe.curveShadows ?? 0) * .11, .5 + (recipe.curveMidtones ?? 0) * .11,
    .75 + (recipe.curveHighlights ?? 0) * .11, 1];
  const lut = new Float32Array(1025);
  for (let index = 0; index < lut.length; index++) {
    const x = index / 256;
    const segment = Math.min(3, Math.floor(x));
    lut[index] = points[segment]! + (points[segment + 1]! - points[segment]!) * (x - segment);
  }
  return lut;
}

export function gradePhoto(frame: ImageData, recipe: VisualRecipe) {
  const { data, width, height } = frame;
  const curve = toneCurve(recipe);
  const exposure = 2 ** recipe.exposure;
  const warmth = recipe.warmth * .11;
  const tint = (recipe.tint ?? 0) * .065;
  const contrast = 1 + recipe.contrast * .48;
  const black = (recipe.blackPoint ?? 0) * .16;
  const white = 1 - (recipe.whitePoint ?? 0) * .18;
  const range = white - black;
  const brilliance = (recipe.brilliance ?? 0) * .21;
  const rolloff = (recipe.rolloff ?? 0) * .22;
  const fade = (recipe.fade ?? 0) * .13;
  const vibrance = (recipe.vibrance ?? 0) * .65;
  const vignette = (recipe.vignette ?? 0) * .24;
  const grain = (recipe.grain ?? 0) * .15;
  const saturation = recipe.saturation + 1;
  const red = recipe.redSaturation ?? 0;
  const amber = recipe.amberSaturation ?? 0;
  const green = recipe.greenSaturation ?? 0;
  const blue = recipe.blueSaturation ?? 0;
  const selective = red || amber || green || blue;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]! / 255, g = data[i + 1]! / 255, b = data[i + 2]! / 255;
    const y = luma(r, g, b);
    const shoulder = smooth((y - .43) / .57);
    const toe = 1 - smooth(y / .67);
    let value = y * (1 + (exposure - 1) * (1 - shoulder * .58));
    value += recipe.shadows * .32 * toe * Math.sqrt(y) + recipe.highlights * .3 * shoulder * Math.sqrt(y);
    value += brilliance * (4 * y * (1 - y)) * (1.15 - 1.85 * y);
    value = ((value - .43) * contrast + .43 - black) / range;
    value = curve[Math.round(unit(value) * 1024)]!;
    value -= rolloff * smooth((value - .56) / .44);
    value += fade * (1 - smooth(value / .55));
    if (vignette || grain) {
      const x = (i / 4) % width / Math.max(1, width - 1) * 2 - 1;
      const yy = Math.floor(i / 4 / width) / Math.max(1, height - 1) * 2 - 1;
      value -= vignette * smooth((x * x + yy * yy - .28) / 1.45);
      const random = (Math.imul(i ^ 0xa3421, 1597334677) >>> 16 & 1023) / 1023 - .5;
      value += grain * random * (.35 + .65 * (1 - Math.abs(2 * y - 1)));
    }
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    let color = saturation * (1 + vibrance * (1 - chroma));
    if (selective) {
      const redWeight = unit(3 * (r - Math.max(g, b)));
      const amberWeight = unit(3 * Math.min(r - b, g - b)) * (1 - unit(3 * Math.abs(r - g)));
      const greenWeight = unit(3 * (g - Math.max(r, b)));
      const blueWeight = unit(3 * (b - Math.max(r, g)));
      color *= 1 + .82 * (red * redWeight + amber * amberWeight + green * greenWeight + blue * blueWeight);
    }
    const balance = .35 + .65 * (4 * y * (1 - y));
    data[i] = 255 * unit(value + (r - y) * color + (warmth + tint * .5) * balance);
    data[i + 1] = 255 * unit(value + (g - y) * color + (warmth * .22 - tint) * balance);
    data[i + 2] = 255 * unit(value + (b - y) * color + (-warmth + tint * .7) * balance);
  }
  const noise = recipe.noiseReduction ?? 0;
  const detail = recipe.definition ?? 0;
  if ((!noise && !detail && !recipe.sharpness) || width < 3 || height < 3) return;
  const source = data.slice();
  const stride = width * 4;
  for (let yy = 1; yy < height - 1; yy++) {
    for (let x = 1; x < width - 1; x++) {
      const i = yy * stride + x * 4;
      const middle = luma(source[i]!, source[i + 1]!, source[i + 2]!);
      for (let channel = 0; channel < 3; channel++) {
        const j = i + channel, original = source[j]!;
        const near = (source[j - 4]! + source[j + 4]! + source[j - stride]! + source[j + stride]!) * .25;
        const difference = original - near;
        const reduction = noise * .76 * (1 - smooth(Math.abs(difference) / 27));
        const midtone = 1 - Math.abs(middle / 127.5 - 1);
        const detailGain = detail * .54 * midtone * (1 - smooth(Math.abs(difference) / 46));
        const sharpening = recipe.sharpness * .36 * (1 - smooth(Math.abs(difference) / 110));
        data[j] = original + difference * (detailGain + sharpening - reduction);
      }
    }
  }
}
