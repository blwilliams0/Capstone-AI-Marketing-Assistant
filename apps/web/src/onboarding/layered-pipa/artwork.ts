import type { Atlas } from './motion';
import manifest from './generated/layers.json';

export interface ArtworkLayer {
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AuraLayer extends ArtworkLayer {
  front: boolean;
  period: number;
  offset: number;
  xDrift: number;
  yDrift: number;
  curl: number;
  stretch: number;
  opacity: number;
  pivot: [number, number];
}

export interface LayeredArtwork {
  width: number;
  height: number;
  neckPivot: [number, number];
  shoulderPivot: [number, number];
  orbAnchor: [number, number];
  avatar: string;
  fallback: ArtworkLayer;
  head: ArtworkLayer;
  shoulders: ArtworkLayer;
  internalLight: ArtworkLayer;
  aura: AuraLayer[];
  transition: Atlas;
}

export const artwork = manifest as LayeredArtwork;

export function assetUrl(path: string) {
  const local = window as Window & { pipaEmbeddedArtwork?: Record<string, string> };
  return local.pipaEmbeddedArtwork?.[path] ?? `${import.meta.env.BASE_URL}brand/pipa-layered/${path}`;
}
