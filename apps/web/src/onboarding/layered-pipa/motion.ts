const ease = (position: number) => {
  const fraction = Math.max(0, Math.min(1, position));
  return fraction * fraction * (3 - 2 * fraction);
};

export function introductionPose(shown: number, openingLength: number, nameLength: number) {
  const greeting = ease(shown / openingLength);
  const name = ease((shown - openingLength) / nameLength);
  const lean = greeting * (1 - name);

  return {
    lean,
    warmth: name * .24,
    auraSpread: name * .032,
  };
}

export interface AtlasSheet {
  path: string;
  columns: number;
  rows: number;
  frames: number;
}

export interface Atlas {
  width: number;
  height: number;
  fps: number;
  sheets: AtlasSheet[];
  orbFrame: number;
}

export function frameAt(elapsed: number, atlas: Atlas) {
  const frame = Math.max(0, Math.floor(elapsed * atlas.fps / 1000));
  let local = frame;
  for (const [sheet, layout] of atlas.sheets.entries()) {
    if (local < layout.frames) {
      return {
        frame,
        sheet,
        x: (local % layout.columns) * atlas.width,
        y: Math.floor(local / layout.columns) * atlas.height,
      };
    }
    local -= layout.frames;
  }
  return undefined;
}
