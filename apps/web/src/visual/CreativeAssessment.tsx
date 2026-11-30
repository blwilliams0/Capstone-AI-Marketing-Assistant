import { creativeDimensions, creativePlacements, creativeRatingLabels, creativeRecommendations, type VisualReviewResult } from '@the-pocket/shared';

const placements = { best_fit: 'Best fit', possible: 'Possible', avoid: 'Avoid' };

export function CreativeAssessment({ review, compact = false, showChannels = false }: {
  review: VisualReviewResult; compact?: boolean; showChannels?: boolean;
}) {
  const { creative } = review;
  const notes = [...new Set([...review.observations, ...review.brandConsiderations, ...review.recommendations, ...review.verify])]
    .filter((note) => note !== creative?.rationale && !creative?.priorities.includes(note));
  return <div className="space-y-2 text-sm">
    {creative ? <>
      <h4 className="font-semibold">{creativeRecommendations[creative.recommendation]}</h4>
      <p>{creative.rationale}</p>
      {!!creative.priorities.length && <ul className="list-disc space-y-1 pl-5">{creative.priorities.map((note) => <li key={note}>{note}</li>)}</ul>}
      {creative.grounding && <p className="text-xs text-studio-muted">{{
        approved_images: 'Approved reference images were available for this review.',
        approved_guidance: 'Approved guidance was available. Visual alignment is provisional without a reference image.',
        provisional: 'Provisional creative guidance pending approved references.',
      }[creative.grounding]}</p>}
    </> : compact && notes[0] && <p>{notes[0]}</p>}
    {showChannels && !!creative?.placements?.length && <ul aria-label="Channel suitability" className="flex flex-wrap gap-2 py-1">
      {creative.placements.map(({ placement, suitability }) => <li key={placement} className="rounded-full border border-studio-linen px-2 py-1 text-xs">
        {creativePlacements[placement]} · {placements[suitability]}
      </li>)}
    </ul>}
    {Boolean(notes.length > (compact && !creative ? 1 : 0) || review.findings?.length || creative?.dimensions?.length || creative?.placements?.length) &&
      <details open={compact ? undefined : true} className="space-y-2">
        <summary className="cursor-pointer font-semibold">Assessment details</summary>
        {!!creative?.dimensions?.length && <dl className="divide-y divide-studio-linen">
          {creative.dimensions.map(({ dimension, rating, evidence }) => <div key={dimension} className="py-1">
            <dt className="font-medium">{creativeDimensions[dimension]} · {creativeRatingLabels[rating]}</dt><dd>{evidence}</dd>
          </div>)}
        </dl>}
        {!!creative?.placements?.length && <div>
          <h4 className="font-semibold">Channel suitability</h4>
          <ul className="list-disc pl-5">{creative.placements.map(({ placement, suitability, evidence }) =>
            <li key={placement}>{creativePlacements[placement]} · {placements[suitability]}. {evidence}</li>)}</ul>
        </div>}
        <ul className="list-disc space-y-1 pl-5">
          {notes.slice(compact && !creative ? 1 : 0).map((note) => <li key={note}>{note}</li>)}
          {review.findings?.map((item) => <li key={item.subject}>Photo {item.subject} · {item.composition} · {item.lighting} · {item.brandAlignment}</li>)}
        </ul>
      </details>}
  </div>;
}
