import type { VisualRecipe } from './visual.js';

export interface ProposedPhotoLook {
  id: string;
  name: string;
  description: string;
  edits: Partial<VisualRecipe> & { version: 2 };
}

/** Practice recipes embody the proposed creative direction. Approval uses Visual Standards. */
export const proposedPhotoLooks: readonly ProposedPhotoLook[] = [
  { id: 'pocket-signature-v2', name: 'The Pocket Signature', description: 'Creamy highlights, warm walnut and quiet editorial depth.',
    edits: { version: 2, warmth: .22, contrast: .17, saturation: -.14, blackPoint: .15, whitePoint: -.08,
      rolloff: .35, highlights: -.12, curveMidtones: .09, grain: .08 } },
  { id: 'after-hours-v2', name: 'After Hours', description: 'Candlelit depth with lifted subject shadows and restrained amber.',
    edits: { version: 2, exposure: .03, shadows: .42, contrast: .19, warmth: .08, amberSaturation: -.22,
      blackPoint: .09, rolloff: .53, highlights: -.28, vignette: .16, grain: .14 } },
  { id: 'at-the-table-v2', name: 'At the Table', description: 'Candid editorial contrast and crisp whites with skin tones kept natural.',
    edits: { version: 2, contrast: .38, blackPoint: .23, whitePoint: .21, saturation: -.09, warmth: .04,
      rolloff: .2, definition: .14, grain: .17 } },
  { id: 'the-craft-v2', name: 'The Craft', description: 'Tactile detail and directional contrast for hands and preparation.',
    edits: { version: 2, contrast: .32, saturation: -.24, brilliance: .12, shadows: .13, blackPoint: .12,
      definition: .53, sharpness: .14, curveMidtones: -.12, vignette: .09 } },
  { id: 'golden-hour-v2', name: 'Golden Hour', description: 'Soft amber, muted greens and film texture for cocktails and warm rooms.',
    edits: { version: 2, warmth: .38, tint: .07, amberSaturation: .14, greenSaturation: -.45, contrast: -.11,
      rolloff: .45, fade: .18, curveHighlights: .14, grain: .14 } },
  { id: 'chefs-table-v2', name: 'Chef’s Table', description: 'Clean whites, ingredient color and gentle texture for plated food.',
    edits: { version: 2, exposure: .09, brilliance: .36, whitePoint: .16, contrast: .12, saturation: -.035,
      rolloff: .3, definition: .32, sharpness: .14, noiseReduction: .16 } },
  { id: 'timeless-v2', name: 'Timeless', description: 'Black-and-white editorial contrast with adjustable grain.',
    edits: { version: 2, saturation: -1, contrast: .31, blackPoint: .12, whitePoint: .10, shadows: .16,
      curveShadows: -.17, curveHighlights: .12, rolloff: .25, grain: .21 } },
  { id: 'carmel-daylight-v2', name: 'Carmel Daylight', description: 'Airy patio light, soft neutrals and restrained olive tones.',
    edits: { version: 2, exposure: .25, shadows: .21, contrast: -.12, warmth: .12, brilliance: .19,
      greenSaturation: -.29, blueSaturation: -.12, rolloff: .41, curveShadows: .13, fade: .08 } },
];
