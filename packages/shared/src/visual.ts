import { z } from 'zod';

const signed = z.number().min(-1).max(1);
const positive = z.number().min(0).max(1);
export const advancedPhotoControls = [
  ['tint', 'Tint', -1], ['vibrance', 'Vibrance', -1], ['brilliance', 'Brilliance', -1],
  ['blackPoint', 'Black point', -1], ['whitePoint', 'White point', -1], ['definition', 'Definition', 0],
  ['noiseReduction', 'Noise reduction', 0], ['rolloff', 'Highlight roll-off', 0], ['fade', 'Faded blacks', 0],
  ['grain', 'Film grain', 0], ['vignette', 'Vignette', -1],
  ['curveShadows', 'Curve shadows', -1], ['curveMidtones', 'Curve midtones', -1], ['curveHighlights', 'Curve highlights', -1],
  ['redSaturation', 'Red saturation', -1], ['amberSaturation', 'Amber saturation', -1],
  ['greenSaturation', 'Green saturation', -1], ['blueSaturation', 'Blue saturation', -1],
] as const;

export const visualRecipeSchema = z.object({
  exposure: z.number().min(-1).max(1),
  warmth: z.number().min(-1).max(1),
  contrast: z.number().min(-1).max(1),
  saturation: z.number().min(-1).max(1),
  highlights: z.number().min(-1).max(1),
  shadows: z.number().min(-1).max(1),
  sharpness: z.number().min(0).max(1),
  presetVersionId: z.uuid().optional(),
  version: z.literal(2).optional(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  crop: z.enum(['original', 'square', 'portrait', 'landscape', 'story', 'wide', 'custom']),
  cropX: signed.optional(), cropY: signed.optional(),
  cropScale: z.number().min(0.2).max(1).optional(),
  customRatio: z.number().min(0.4).max(3).optional(),
  straighten: z.number().min(-15).max(15).optional(),
  tint: signed.optional(), vibrance: signed.optional(), brilliance: signed.optional(),
  blackPoint: signed.optional(), whitePoint: signed.optional(), definition: positive.optional(),
  noiseReduction: positive.optional(), rolloff: positive.optional(), fade: positive.optional(),
  grain: positive.optional(), vignette: signed.optional(),
  curveShadows: signed.optional(), curveMidtones: signed.optional(), curveHighlights: signed.optional(),
  redSaturation: signed.optional(), amberSaturation: signed.optional(), greenSaturation: signed.optional(), blueSaturation: signed.optional(),
}).strict().refine((value) => (value.crop !== 'custom' || value.customRatio !== undefined) &&
  (value.version === 2 || !(value.crop === 'custom' || value.crop === 'story' || value.crop === 'wide' ||
    value.cropX !== undefined || value.cropY !== undefined || value.cropScale !== undefined ||
    value.customRatio !== undefined || value.straighten !== undefined ||
    advancedPhotoControls.some(([key]) => value[key] !== undefined))), 'Advanced adjustments require recipe version 2 and custom crop needs a ratio.');
export type VisualRecipe = z.infer<typeof visualRecipeSchema>;

export const visualUploadSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().optional(),
  label: z.string().trim().min(1).max(100),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  edits: visualRecipeSchema.optional(),
}).refine((value) => Boolean(value.parentId) === Boolean(value.edits) && value.id !== value.parentId);

export const visualReviewSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(3).refine((ids) => new Set(ids).size === ids.length),
  privacyConfirmed: z.literal(true),
  request: z.string().trim().min(3).max(2000).optional(),
  conversationId: z.uuid().optional(),
  startConversation: z.boolean().optional(),
  mode: z.literal('brand_consistency').optional(),
  detail: z.enum(['conversation', 'studio']).optional(),
  renderedPreview: z.object({
    jpeg: z.string().min(8).max(700_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
    recipe: visualRecipeSchema,
    compareSource: z.boolean(),
  }).strict().optional(),
}).refine((value) => !value.renderedPreview || value.ids.length === 1, 'A rendered preview must name exactly one source.');
const reviewNotes = z.array(z.string().trim().min(1).max(400)).max(6);
export const creativeDimensions = {
  brand: 'Brand alignment', sophistication: 'Sophistication', editorial: 'Editorial quality', authenticity: 'Authenticity',
  storytelling: 'Visual storytelling', atmosphere: 'Atmosphere', appeal: 'Food and beverage appeal', composition: 'Composition',
  technical: 'Lighting and technical quality', emotion: 'Emotional appeal', marketing: 'Marketing suitability', references: 'Approved reference consistency',
} as const;
export const creativePlacements = {
  instagram_grid: 'Instagram grid', stories: 'Instagram Stories', facebook: 'Facebook', website: 'Website',
  email: 'Email', private_events: 'Private events', menu: 'Seasonal menus', behind_the_scenes: 'Behind the scenes',
} as const;
export const creativeRecommendations = {
  ready: 'Ready to use', minor_edits: 'Recommended after minor edits', casual: 'Suitable for casual content only',
  reshoot: 'Reshoot recommended', unsuitable: 'Unsuitable for the intended use',
} as const;
export const creativeRatingLabels = {
  strong: 'Strong', adequate: 'Adequate', needs_attention: 'Needs attention', not_applicable: 'N/A',
} as const;
const labelKeys = <T extends Record<string, string>>(labels: T) => Object.keys(labels) as (keyof T & string)[];
const creativeAssessment = z.object({
  recommendation: z.enum(labelKeys(creativeRecommendations)),
  rationale: z.string().trim().min(1).max(360),
  priorities: z.array(z.string().trim().min(1).max(220)).max(3),
  dimensions: z.array(z.object({
    dimension: z.enum(labelKeys(creativeDimensions)),
    rating: z.enum(labelKeys(creativeRatingLabels)),
    evidence: z.string().trim().min(1).max(220),
  })).length(12).refine((items) => new Set(items.map(({ dimension }) => dimension)).size === items.length).optional(),
  placements: z.array(z.object({
    placement: z.enum(labelKeys(creativePlacements)),
    suitability: z.enum(['best_fit', 'possible', 'avoid']),
    evidence: z.string().trim().min(1).max(220),
  })).max(5).refine((items) => new Set(items.map(({ placement }) => placement)).size === items.length).optional(),
  grounding: z.enum(['approved_images', 'approved_guidance', 'provisional']).optional(),
});
export const visualReviewResultSchema = z.object({
  observations: reviewNotes,
  brandConsiderations: reviewNotes,
  recommendations: reviewNotes,
  verify: reviewNotes,
  findings: z.array(z.object({
    subject: z.number().int().min(1).max(3),
    composition: z.string().trim().min(1).max(400),
    lighting: z.string().trim().min(1).max(400),
    brandAlignment: z.string().trim().min(1).max(400),
  })).max(3).optional(),
  recommendedSubject: z.number().int().min(1).max(3).optional(),
  referenceVersions: z.array(z.uuid()).max(2).optional(),
  approvedKnowledgeKeys: z.array(z.string().max(12)).max(6).optional(),
  suggestedRecipe: visualRecipeSchema.optional(),
  creative: creativeAssessment.optional(),
  styles: z.array(z.object({ name: z.string().trim().min(1).max(80), reason: z.string().trim().min(1).max(180),
    recipe: visualRecipeSchema })).max(2).refine((items) => new Set(items.map(({ name }) => name)).size === items.length).optional(),
});
export type VisualReviewResult = z.infer<typeof visualReviewResultSchema>;

const briefReviewNotes = z.array(z.string().trim().min(1).max(200)).max(2);
export const conversationalPhotoReviewSchema = visualReviewResultSchema.omit({ styles: true }).extend({
  observations: briefReviewNotes,
  brandConsiderations: briefReviewNotes,
  recommendations: briefReviewNotes,
  verify: briefReviewNotes,
  creative: creativeAssessment.omit({ dimensions: true }).extend({
    rationale: z.string().trim().min(1).max(260),
    priorities: briefReviewNotes,
  }).optional(),
});
export type RenderedPhotoEvidence = {
  sourceAssetId: string; sourceSha256: string; renderedSha256: string;
  recipe: VisualRecipe; comparedWithSource: boolean;
};

export interface VisualAsset {
  id: string;
  owned?: boolean;
  sharing?: "private" | "team" | "management";
  parentId: string | null;
  label: string;
  sha256: string;
  createdAt: string;
  edits: VisualRecipe | null;
}

export const collectionKindSchema = z.enum(['album', 'feed']);
export const collectionVisibilitySchema = z.enum(['private', 'team', 'management']);
export const collectionEntrySchema = z.object({ assetId: z.uuid(), existingFeed: z.boolean().default(false) });
export const collectionInputSchema = z.object({
  kind: collectionKindSchema,
  name: z.string().trim().min(1).max(80),
  visibility: collectionVisibilitySchema,
  items: z.array(collectionEntrySchema).max(100),
  revision: z.number().int().positive().optional(),
  baselineRevision: z.number().int().nonnegative().nullable().optional(),
}).superRefine((value, ctx) => {
  if (new Set(value.items.map((item) => item.assetId)).size !== value.items.length
    || (value.kind === 'feed' && value.items.length > 24)
    || (value.kind === 'album' && value.items.some((item) => item.existingFeed))) {
    ctx.addIssue({ code: 'custom', message: 'Invalid collection entries.' });
  }
});
export type VisualCollection = Omit<z.output<typeof collectionInputSchema>, 'revision'> & {
  id: string;
  revision: number;
  editable: boolean;
  owned?: boolean;
  restaurantDefault?: boolean;
  feedSlots?: (z.output<typeof collectionEntrySchema> | null)[];
};

export const practicePhotoPresets = [
  { name: 'The Signature', edits: { warmth: 0.12, contrast: 0.03, saturation: -0.06, sharpness: 0.08 } },
  { name: 'Evening at The Pocket', edits: { exposure: 0.15, warmth: 0.08, highlights: -0.22, shadows: 0.16 } },
  { name: 'Carmel Daylight', edits: { warmth: -0.05, exposure: 0.07, highlights: -0.2, saturation: -0.04 } },
  { name: 'Behind the Experience', edits: { contrast: 0.13, saturation: -0.09, shadows: 0.08, sharpness: 0.15 } },
];


export const visualEditRequestSchema = z.object({
  conversationId: z.uuid().optional(),
  assetId: z.uuid(),
  request: z.string().trim().min(3).max(2000),
  currentRecipe: visualRecipeSchema,
  previousRequests: z.array(z.string().trim().min(1).max(600)).max(3).optional(),
  privacyConfirmed: z.literal(true),
});
export const visualEditResultSchema = z.object({
  recipe: visualRecipeSchema,
  changedFields: z.array(z.enum([
    'version', 'exposure', 'warmth', 'contrast', 'saturation', 'highlights', 'shadows', 'sharpness',
    'crop', 'rotation', 'cropScale', 'cropX', 'cropY', 'customRatio', 'straighten', 'presetVersionId',
    ...advancedPhotoControls.map(([key]) => key),
  ])).max(40).refine((fields) => new Set(fields).size === fields.length).optional(),
  rationale: z.string().trim().min(1).max(1000),
  observations: z.array(z.string().trim().min(1).max(300)).max(5).optional(),
  verify: z.array(z.string().trim().min(1).max(300)).max(5).optional(),
});
export type VisualEditResult = z.infer<typeof visualEditResultSchema>;

const standardText = {
  title: z.string().trim().min(1).max(100),
  rationale: z.string().trim().min(1).max(2000),
  category: z.string().trim().min(1).max(60),
  itemId: z.uuid().optional(),
};
export const visualStandardInputSchema = z.discriminatedUnion('kind', [
  z.object({ ...standardText, kind: z.literal('reference'), assetId: z.uuid(), classification: z.enum(['on_brand', 'off_brand', 'adjust', 'inspiration']) }),
  z.object({ ...standardText, kind: z.literal('preset'), recipe: visualRecipeSchema.refine((recipe) => !recipe.presetVersionId) }),
]);
export interface VisualStandard {
  itemId: string;
  versionId: string;
  liveImageAllowed?: boolean;
  version: number;
  title: string;
  rationale: string;
  category: string;
  kind: 'reference' | 'preset';
  status: 'proposed' | 'approved' | 'rejected' | 'superseded';
  assetId: string | null;
  classification: 'on_brand' | 'off_brand' | 'adjust' | 'inspiration' | null;
  recipe: VisualRecipe | null;
}

export const feedBaselineEntrySchema = z.object({
  assetId: z.uuid(),
  publishedOn: z.iso.date().optional(),
  postUrl: z.url({ protocol: /^https$/ }).max(500).refine((value) => {
    const url = new URL(value);
    return ['instagram.com', 'www.instagram.com'].includes(url.hostname) && !url.username && !url.password && !url.port
      && /^\/(p|reel|tv)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
  }).optional(),
}).strict();
export type FeedBaselineEntry = z.infer<typeof feedBaselineEntrySchema>;
export interface FeedBaseline {
  revision: number;
  items: (FeedBaselineEntry | null)[];
}
export const feedExcludedPositionSchema = z.object({
  position: z.number().int().min(1).max(100),
  reason: z.enum(['unavailable', 'recorded', 'review_limit', 'duplicate']),
});
export const formalFeedPhotoSchema = z.object({
  postId: z.uuid(), versionId: z.uuid(), position: z.number().int().min(1).max(100),
}).strict();
export const feedReviewRequestSchema = z.object({
  layout: z.object({ id: z.uuid(), revision: z.number().int().positive() }).optional(),
  photos: z.array(z.object({ assetId: z.uuid(), existingFeed: z.boolean(), position: z.number().int().min(1).max(100).optional(), source: z.enum(['planned', 'baseline', 'layout_existing']).optional() }).strict()).max(9)
    .refine((photos) => new Set(photos.map((photo) => photo.assetId)).size === photos.length),
  baselineRevision: z.number().int().nonnegative().optional(),
  formalPhotos: z.array(formalFeedPhotoSchema).max(9).optional(),
  excluded: z.array(feedExcludedPositionSchema).max(100).optional(),
  instruction: z.string().trim().max(600).optional(),
  privacyConfirmed: z.literal(true),
}).strict().refine(({ photos, formalPhotos = [] }) => photos.length + formalPhotos.length >= 2
  && photos.length + formalPhotos.length <= 9 && new Set(formalPhotos.map(({ postId }) => postId)).size === formalPhotos.length);

export const feedSubjects = {
  food: 'Food', beverage: 'Wine and cocktails', interiors: 'Interiors', patio: 'Pergola / outdoor dining', people: 'Human presence',
  craft: 'Culinary craft', hospitality: 'Hospitality', seasonal: 'Seasonal relevance',
} as const;
export const feedReviewResultSchema = z.object({
  observations: z.array(z.string().trim().min(1).max(400)).min(1).max(5),
  suggestions: z.array(z.string().trim().min(1).max(400)).max(5),
  uncertainty: z.string().trim().min(1).max(500),
  findings: z.array(z.object({ position: z.number().int().min(1).max(100), observation: z.string().trim().min(1).max(320) })).max(9).optional(),
  plannedOrder: z.array(z.number().int().min(1).max(100)).min(2).max(9).optional(),
  story: z.object({
    summary: z.string().trim().min(1).max(500),
    subjects: z.array(z.object({
      subject: z.enum(labelKeys(feedSubjects)),
      coverage: z.enum(['visible', 'limited', 'unclear']),
      evidence: z.string().trim().min(1).max(180),
    })).max(8).refine((subjects) => new Set(subjects.map(({ subject }) => subject)).size === subjects.length),
    adjustments: z.array(z.object({
      action: z.enum(['insert', 'replace', 'move']),
      position: z.number().int().min(1).max(100).optional(),
      idea: z.string().trim().min(1).max(220),
    }).refine((item) => item.action === 'insert' || !!item.position)).max(4),
  }).optional(),
});
export type FeedReviewResult = z.infer<typeof feedReviewResultSchema>;

export interface SavedFeedEvaluation {
  id: string;
  layoutId: string | null;
  layoutRevision: number | null;
  photos: z.infer<typeof feedReviewRequestSchema>['photos'];
  baselineRevision?: number | null;
  provider?: 'anthropic' | 'mock';
  formalPhotos?: z.infer<typeof formalFeedPhotoSchema>[];
  excluded?: z.infer<typeof feedExcludedPositionSchema>[];
  outdated?: boolean;
  result: FeedReviewResult;
  createdAt: string;
}

export interface CreativeEvent {
  id: string;
  kind: 'review' | 'recommendation' | 'derivative';
  assetIds: string[];
  createdAt: string;
  payload: {
    request?: string;
    labels?: string[];
    review?: Omit<VisualReviewResult, 'approvedKnowledgeKeys'> & {
      approvedKnowledge?: { versionId: string; title: string; kind: string }[];
      renderedEvidence?: RenderedPhotoEvidence;
    };
    mode?: 'brand_consistency';
    recipe?: VisualRecipe;
    previousRecipe?: VisualRecipe;
    rationale?: string;
    simulated?: boolean;
  };
}
