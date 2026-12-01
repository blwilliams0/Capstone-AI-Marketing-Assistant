import { z } from 'zod';
import {
  advancedPhotoControls, conversationalPhotoReviewSchema, visualRecipeSchema, visualEditResultSchema,
  visualReviewResultSchema, type VisualRecipe, type VisualReviewResult,
} from '@the-pocket/shared';

const basic = ['exposure', 'warmth', 'contrast', 'saturation', 'highlights', 'shadows', 'sharpness'] as const;
const fields = [...basic, ...advancedPhotoControls.map(([field]) => field)] as const;
const geometry = ['crop', 'rotation', 'cropScale', 'cropX', 'cropY', 'customRatio', 'straighten'] as const;
const patch = z.object({
  adjustments: z.array(z.object({ field: z.enum(fields), value: z.number().min(-1).max(1) })).max(fields.length),
  presetVersionId: z.uuid().optional(),
});
type Patch = z.infer<typeof patch>;
const neutral: VisualRecipe = { exposure: 0, warmth: 0, contrast: 0, saturation: 0, highlights: 0, shadows: 0, sharpness: 0, crop: 'original' };

function resolvePatch(p: Patch, current: VisualRecipe, presets: ReadonlyMap<string, VisualRecipe>): VisualRecipe | null {
  if (new Set(p.adjustments.map(({ field }) => field)).size !== p.adjustments.length) return null;
  const preset = p.presetVersionId ? presets.get(p.presetVersionId) : undefined;
  if (p.presetVersionId && !preset) return null;
  const recipe = preset
    ? { ...current, ...preset, ...Object.fromEntries(geometry.map(field => [field, current[field]])),
      version: current.version ?? preset.version, presetVersionId: p.presetVersionId }
    : { ...current };
  for (const { field, value } of p.adjustments) {
    recipe[field] = value;
    if (advancedPhotoControls.some(([name]) => field === name)) recipe.version = 2;
  }
  const checked = visualRecipeSchema.safeParse(recipe);
  return checked.success ? checked.data : null;
}

const wireStyle = z.object({ ...visualReviewResultSchema.shape.styles.unwrap().element.shape, recipe: patch });
const wireStudio = visualReviewResultSchema.extend({
  suggestedRecipe: patch.optional(),
  styles: z.array(wireStyle).max(2).optional(),
});
const verdict = conversationalPhotoReviewSchema.shape.creative.unwrap().shape;
const shortNote = z.string().trim().min(1).max(200);
const placement = verdict.placements.unwrap().element;
// Use explicit slots for the short assessment. The SDK encodes array maxima as model
// guidance rather than grammar constraints. Studio keeps its separate, detailed contract.
const wireConversation = z.strictObject({
  recommendation: verdict.recommendation,
  visualReason: verdict.rationale,
  observation: shortNote,
  nextStep: shortNote,
  brandFit: shortNote.optional(),
  verify: shortNote.optional(),
  placement: placement.optional(),
  alternatePlacement: placement.optional(),
  recommendedSubject: conversationalPhotoReviewSchema.shape.recommendedSubject,
  approvedKnowledgeKeys: conversationalPhotoReviewSchema.shape.approvedKnowledgeKeys,
  suggestedRecipe: patch.optional(),
});

export function photoReviewOutput(detailed: boolean, presets: ReadonlyMap<string, VisualRecipe>) {
  if (!detailed) return {
    schema: wireConversation,
    parse(value: unknown): VisualReviewResult | null {
      const result = wireConversation.safeParse(value);
      if (!result.success) return null;
      const { recommendation, visualReason, observation, nextStep, brandFit, verify,
        placement: primary, alternatePlacement, recommendedSubject, approvedKnowledgeKeys, suggestedRecipe } = result.data;
      const recipe = suggestedRecipe && resolvePatch(suggestedRecipe, neutral, presets);
      if (suggestedRecipe && !recipe) return null;
      const validated = conversationalPhotoReviewSchema.safeParse({
        observations: [observation], brandConsiderations: brandFit ? [brandFit] : [],
        recommendations: [nextStep], verify: verify ? [verify] : [],
        recommendedSubject, approvedKnowledgeKeys, suggestedRecipe: recipe || undefined,
        creative: { recommendation, rationale: visualReason, priorities: [nextStep],
          placements: [primary, alternatePlacement].filter(item => item !== undefined) },
      });
      return validated.success ? validated.data : null;
    },
  };
  return {
    schema: wireStudio,
    parse(value: unknown): VisualReviewResult | null {
      const result = wireStudio.safeParse(value);
      if (!result.success) return null;
      const { suggestedRecipe, styles, ...output } = result.data;
      const recipe = suggestedRecipe && resolvePatch(suggestedRecipe, neutral, presets);
      const resolved = styles?.map(style => ({ ...style, recipe: resolvePatch(style.recipe, neutral, presets) }));
      if ((suggestedRecipe && !recipe) || resolved?.some(style => !style.recipe)) return null;
      const validated = visualReviewResultSchema.safeParse({
        ...output, suggestedRecipe: recipe || undefined, styles: resolved,
      });
      return validated.success ? validated.data : null;
    },
  };
}

const wireEdit = visualEditResultSchema.omit({ recipe: true, changedFields: true }).extend({ patch });

export function photoEditOutput(current: VisualRecipe, presets: ReadonlyMap<string, VisualRecipe>) {
  return {
    schema: wireEdit,
    parse(value: unknown) {
      const result = wireEdit.safeParse(value);
      if (!result.success) return null;
      const { patch, ...output } = result.data;
      const recipe = resolvePatch(patch, current, presets);
      if (!recipe) return null;
      const changedFields = (Object.keys(recipe) as (keyof VisualRecipe)[]).filter(field => recipe[field] !== current[field]);
      return { ...output, recipe, changedFields };
    },
  };
}
