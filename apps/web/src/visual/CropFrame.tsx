import { useRef, type PointerEvent } from 'react';
import type { VisualRecipe } from '@the-pocket/shared';
import { photoGeometry } from './render';

const handles = [
  ['top left', -1, -1], ['top', 0, -1], ['top right', 1, -1], ['right', 1, 0],
  ['bottom right', 1, 1], ['bottom', 0, 1], ['bottom left', -1, 1], ['left', -1, 0],
] as const;
const bound = (value: number, min = -1, max = 1) => Math.max(min, Math.min(max, value));
type Point = { x: number; y: number };
type Drag = { anchor: Point; recipe: VisualRecipe; handle?: typeof handles[number] };

export function CropFrame({ width, height, recipe, guides, change }: {
  width: number; height: number; recipe: VisualRecipe; guides: boolean; change: (value: VisualRecipe) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<Drag | null>(null);
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const geometry = photoGeometry(width, height, { ...recipe, rotation: 0 });

  function distance() {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) : 0;
  }

  function down(event: PointerEvent, handle?: typeof handles[number]) {
    if (!area.current || event.button !== 0) return;
    event.stopPropagation();
    area.current.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size === 1) drag.current = { anchor: point, recipe, handle };
    else if (pointers.current.size === 2) pinch.current = { distance: distance(), scale: recipe.cropScale ?? 1 };
  }

  function move(event: PointerEvent) {
    if (!area.current || !pointers.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pinch.current) {
      change({ ...recipe, version: 2, cropScale: bound(pinch.current.scale * pinch.current.distance / distance(), .2) });
      return;
    }
    const start = drag.current;
    if (!start) return;
    const rect = area.current.getBoundingClientRect();
    const dx = (point.x - start.anchor.x) * width / rect.width;
    const dy = (point.y - start.anchor.y) * height / rect.height;
    const previous = photoGeometry(width, height, { ...start.recipe, rotation: 0 });
    const cosine = Math.cos(previous.angle);
    const sine = Math.sin(previous.angle);
    const availableX = Math.max(0, width - previous.sw * Math.abs(cosine) - previous.sh * Math.abs(sine)) / 2;
    const availableY = Math.max(0, height - previous.sw * Math.abs(sine) - previous.sh * Math.abs(cosine)) / 2;
    if (!start.handle) {
      change({ ...start.recipe, version: 2,
        cropX: availableX ? bound((previous.panX + dx) / availableX) : 0,
        cropY: availableY ? bound((previous.panY + dy) / availableY) : 0 });
      return;
    }
    const [, x, y] = start.handle;
    const dw = x * (dx * cosine - dy * sine) / previous.sw;
    const dh = y * (dx * sine + dy * cosine) / previous.sh;
    const factor = 1 + (x && y ? (dw + dh) / 2 : dw + dh);
    const cropScale = bound((start.recipe.cropScale ?? 1) * factor, .2);
    const newRatio = x && y || start.recipe.crop !== 'custom' ? start.recipe.customRatio
      : bound((start.recipe.customRatio ?? 1) * (x ? factor : 1 / Math.max(factor, .25)), .4, 3);
    change({ ...start.recipe, version: 2, cropScale, ...(newRatio !== undefined && { customRatio: newRatio }) });
  }

  function release(event: PointerEvent) {
    pointers.current.delete(event.pointerId);
    drag.current = null;
    pinch.current = null;
  }

  return <div ref={area} className="absolute inset-0 touch-none overflow-hidden" aria-label="Interactive crop preview"
    onPointerDown={(event) => down(event)} onPointerMove={move} onLostPointerCapture={release} onPointerCancel={release}>
    <div className="absolute cursor-move border border-white" style={{
      left: `${50 + geometry.panX / width * 100}%`, top: `${50 + geometry.panY / height * 100}%`,
      width: `${geometry.sw / width * 100}%`, height: `${geometry.sh / height * 100}%`,
      transform: `translate(-50%, -50%) rotate(${-(recipe.straighten ?? 0)}deg)`, boxShadow: '0 0 0 100vmax rgba(0,0,0,.55)',
    }}>
      {guides && <div aria-hidden="true" className="pointer-events-none absolute inset-x-1/3 inset-y-0 border-x border-white/60 before:absolute before:inset-y-1/3 before:left-[-100%] before:right-[-100%] before:border-y before:border-white/60" />}
      {handles.map((handle) => {
        const [label, x, y] = handle;
        return <button key={label} type="button" aria-label={`Resize crop from ${label}`}
          className="absolute z-10 grid size-8 -translate-x-1/2 -translate-y-1/2 cursor-crosshair place-items-center rounded-full focus-visible:bg-studio-heritage/70"
          style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%` }} onPointerDown={(event) => down(event, handle)}
          onKeyDown={(event) => {
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            const outward = event.key === 'ArrowUp' && y < 0 || event.key === 'ArrowDown' && y > 0
              || event.key === 'ArrowLeft' && x < 0 || event.key === 'ArrowRight' && x > 0;
            change({ ...recipe, version: 2, cropScale: bound((recipe.cropScale ?? 1) + (outward ? .02 : -.02), .2) });
          }}><span className="size-2.5 rounded-sm border border-studio-midnight bg-white" /></button>;
      })}
    </div>
  </div>;
}
