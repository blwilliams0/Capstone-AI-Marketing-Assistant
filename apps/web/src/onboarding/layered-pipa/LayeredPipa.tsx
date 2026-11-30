import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { assetUrl, type ArtworkLayer, type AuraLayer, type LayeredArtwork } from './artwork';
import { introductionPose } from './motion';
import { observeArtwork } from './visibility';
import './layered-pipa.css';

type Progress = { shown: number; openingLength: number; nameLength: number; total: number };

function place(layer: ArtworkLayer, art: LayeredArtwork): CSSProperties {
  return {
    left: `${layer.x / art.width * 100}%`,
    top: `${layer.y / art.height * 100}%`,
    width: `${layer.width / art.width * 100}%`,
    height: `${layer.height / art.height * 100}%`,
  };
}

function pivot(point: [number, number], art: LayeredArtwork) {
  return `${point[0] / art.width * 100}% ${point[1] / art.height * 100}%`;
}

function ArtImage({ layer, art, className, onError }: { layer: ArtworkLayer; art: LayeredArtwork; className?: string; onError?: () => void }) {
  return <img src={assetUrl(layer.path)} alt="" decoding="async" draggable={false} className={className} style={place(layer, art)}
    data-pipa-settle={className === 'pipa-layer-lights' ? '' : undefined} onError={onError} />;
}

function Wisp({ layer, art, onError }: { layer: AuraLayer; art: LayeredArtwork; onError: () => void }) {
  const style = {
    '--wisp-duration': `${layer.period}s`,
    '--wisp-delay': `${layer.offset}s`,
    '--wisp-x': `${layer.xDrift / art.width * 100}%`,
    '--wisp-y': `${layer.yDrift / art.height * 100}%`,
    '--wisp-curl': `${layer.curl}deg`,
    '--wisp-stretch': layer.stretch,
    '--wisp-opacity': layer.opacity,
    transformOrigin: pivot(layer.pivot, art),
  } as CSSProperties;

  return <span className="pipa-layer pipa-layer-wisp" data-pipa-settle="" style={style}>
    <ArtImage layer={layer} art={art} onError={onError} />
  </span>;
}

export function LayeredPipa({ art, mode, progress, reduced }: {
  art: LayeredArtwork;
  mode: 'welcome' | 'advisor';
  progress?: Progress;
  reduced?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [systemReduce, setSystemReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const still = failed || (reduced ?? systemReduce);
  const introducing = progress && progress.shown < progress.total;
  const { lean, warmth, auraSpread } = introducing
    ? introductionPose(progress.shown, progress.openingLength, progress.nameLength)
    : { lean: 0, warmth: 0, auraSpread: 0 };

  useEffect(() => {
    const element = host.current;
    if (element) return observeArtwork(element, () => {});
  }, []);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const follow = () => setSystemReduce(query.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);
  const showStill = () => setFailed(true);

  const style = {
    aspectRatio: `${art.width} / ${art.height}`,
    '--pipa-lean': lean,
    '--pipa-warmth': warmth,
    '--pipa-spread': 1 + auraSpread,
  } as CSSProperties;

  return <div ref={host} className={`pipa-layered pipa-layered--${mode}`} style={style} aria-hidden="true"
    data-idle={String(!introducing)}>
    {still ? <ArtImage layer={art.fallback} art={art} className="pipa-layer-still" /> : <div className="pipa-layered-motion">
      <div className="pipa-layer pipa-layer-aura">
        {art.aura.filter(layer => !layer.front).map(layer => <Wisp layer={layer} art={art} key={layer.path} onError={showStill} />)}
      </div>
      <div className="pipa-layer pipa-layer-shoulders" data-pipa-settle="" style={{ transformOrigin: pivot(art.shoulderPivot, art) }}>
        <ArtImage layer={art.shoulders} art={art} onError={showStill} />
      </div>
      <div className="pipa-layer pipa-layer-head" data-pipa-settle="" style={{ transformOrigin: pivot(art.neckPivot, art) }}>
        <ArtImage layer={art.head} art={art} onError={showStill} />
        <ArtImage layer={art.internalLight} art={art} className="pipa-layer-lights" onError={showStill} />
      </div>
      <div className="pipa-layer pipa-layer-aura">
        {art.aura.filter(layer => layer.front).map(layer => <Wisp layer={layer} art={art} key={layer.path} onError={showStill} />)}
      </div>
    </div>}
  </div>;
}
