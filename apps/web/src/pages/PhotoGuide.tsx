import { Card } from '../ui';
import { Link } from 'react-router';

const SECTIONS: { title: string; tips: string[] }[] = [
  {
    title: 'Before you start',
    tips: [
      'Wipe the phone lens. Most blurry, hazy restaurant photos come from a smudged lens.',
      'Start with available light. If you use flash for a deliberate candid look, check skin tones and reflections.',
      'Clean up the background: no reservation screens, receipts, staff-only areas, cleaning supplies or clutter.',
      'Ask the kitchen for a plate that looks exactly like what guests get. Never style a dish differently from how it is served.',
    ],
  },
  {
    title: 'Light',
    tips: [
      'Daylight from a window or the Pergola is best. Put the dish beside the light, not under it.',
      'Late afternoon and the hour before sunset give warm, soft light, which is ideal for the Pergola.',
      'In the evening, use the restaurant’s own lighting and candles. Hold still, or rest your elbows on the table, to avoid blur.',
      'Avoid overhead spotlights directly above a plate: they make harsh shadows.',
    ],
  },
  {
    title: 'Food and wine',
    tips: [
      'Shoot from straight above for flat dishes such as pizzas and salads, and from the side at table height for tall dishes and glasses.',
      'Fill most of the frame with the dish. Step closer instead of zooming in.',
      'Include a hint of context, like a wine glass, a hand or the table, so it feels like a real evening and not a menu photo.',
      'For wine, pour while someone takes the photo, or show the bottle label clearly and the right way up.',
    ],
  },
  {
    title: 'The Pergola and the dining room',
    tips: [
      'Take one wide photo of the Pergola as it is set for service.',
      'Hold the phone level. Tilted walls and posts look careless.',
      'Show only current, verified features when photographing the Pergola.',
    ],
  },
  {
    title: 'People and privacy',
    tips: [
      'Never post a guest who can be recognised unless they have clearly agreed. Hands, backs and blurred backgrounds are safer.',
      'Ask staff and the chef before featuring them.',
      'Do not photograph tickets, the reservation book, guest names or table notes.',
    ],
  },
  {
    title: 'Before you post',
    tips: [
      'Take several shots and choose the sharpest. Make a carousel of 3 to 5 photos: close-up, context, wide.',
      'Edit gently: straighten, crop and brighten a little. Avoid heavy filters so food colours stay true.',
      'Use the photos that match the approved post. If the photo changes what the post promises, check with whoever approved it.',
    ],
  },
];

export function PhotoGuide() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Photo guide</h1>
        <p className="text-sm text-stone-600">
          Practical tips for phone photos of the food, the wine and the Pergola. Each draft from the assistant also includes a photo plan for that post.
        </p>
      </div>
      <Card title="Photographic direction">
        <div className="space-y-3 text-sm">
          <p className="font-semibold">Management confirmed the creative direction on December 2, 2026. Review individual image permissions separately.</p>
          <p>Photograph the experience of dining at The Pocket. Aim for intimate, cinematic and European-inspired editorial images with warmth, natural texture and understated luxury. Balance plated food with wine service, cocktail preparation, culinary craft, the dining room, the Pergola and candid moments of hospitality.</p>
          <p>Look for espresso, walnut, deep burgundy, olive, warm amber, cream and natural blacks in the scene. Use directional light, intentional shadows, controlled highlights and soft tonal transitions. Preserve ingredient colors, natural movement and small imperfections.</p>
          <p>Avoid harsh sharpening, exaggerated HDR, orange casts, heavy saturation and overly staged compositions. A deliberate blur can tell the story of a cocktail shake. Choose a sharper frame when the guest needs to see the dish clearly.</p>
          <Link to="/knowledge" className="underline">Open Brand Studio to propose authorized references</Link>
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.title} title={s.title}>
            <ul className="list-disc space-y-2 pl-5 text-sm">
              {s.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
