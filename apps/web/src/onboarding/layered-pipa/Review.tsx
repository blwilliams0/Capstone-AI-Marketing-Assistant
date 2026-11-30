import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { artwork } from './artwork';
import { LayeredPipa } from './LayeredPipa';
import { PipaTransition } from './PipaTransition';
import '../../index.css';
import './review.css';

const opening = "Welcome to The Pocket's Marketing Studio.";
const name = 'My name is P.I.P.A.';
const description = 'Pocket Intelligence and Planning Assistant';
const total = opening.length + name.length + description.length;

function Review() {
  const [view, changeView] = useState<'welcome' | 'advisor' | 'close'>('welcome');
  const [background, setBackground] = useState('cream');
  const [mobile, setMobile] = useState(false);
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [shown, setShown] = useState(() => reduced ? total : 0);
  const [leaving, setLeaving] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (view !== 'welcome' || shown === total || reduced) return;
    const timer = setTimeout(() => setShown(previous => Math.min(total, previous + 2)), 38);
    return () => clearTimeout(timer);
  }, [view, shown, reduced]);

  function open(scene: typeof view) {
    changeView(scene);
    setLeaving(false);
    setFinished(false);
    setShown(scene === 'welcome' && !reduced ? 0 : total);
  }

  const complete = () => {
    setLeaving(false);
    setFinished(true);
  };

  return <main className="pipa-review">
    <header><p className="pipa-review-brand">The Pocket · Visual review</p><h1>Meet P.I.P.A.</h1></header>
    <div className="pipa-review-controls">
      <button type="button" aria-pressed={view==='welcome'} onClick={() => open('welcome')}>Welcome</button>
      <button type="button" aria-pressed={view==='advisor'} onClick={() => open('advisor')}>Advisor idle</button>
      <button type="button" aria-pressed={view==='close'} onClick={() => open('close')}>Close-up</button>
      <label>Surface <select value={background} onChange={e=>setBackground(e.target.value)}>
        <option value="cream">French Cream</option><option value="pearl">Milky Pearl</option><option value="linen">Soft Linen</option>
      </select></label>
      <label><input type="checkbox" checked={mobile} onChange={e=>setMobile(e.target.checked)} /> Mobile</label>
      <label><input type="checkbox" checked={reduced} onChange={e=>{setReduced(e.target.checked);if(e.target.checked)setShown(total);}} /> Reduced motion</label>
    </div>
    <section aria-label={`${view} character preview`} className={`pipa-review-stage pipa-review-stage--${background} ${mobile ? 'pipa-review-stage--mobile' : ''}`}>
      {view === 'welcome' ? <div className="pipa-review-welcome">
        <h2><span className="sr-only">{opening}</span><span aria-hidden="true">{opening.slice(0,shown)}</span></h2>
        {!finished && <PipaTransition art={artwork} active={leaving} reduced={reduced} onDone={complete}>
          <LayeredPipa art={artwork} mode="welcome" reduced={reduced} progress={{shown,openingLength:opening.length,nameLength:name.length,total}} />
        </PipaTransition>}
        {finished && <p className="pipa-review-finished" role="status">Guided tour begins</p>}
        <p className="pipa-review-name"><span className="sr-only">{name}</span><span aria-hidden="true">{name.slice(0,Math.max(0,shown-opening.length))}</span></p>
        <p className="pipa-review-description"><span className="sr-only">{description}</span><span aria-hidden="true">{description.slice(0,Math.max(0,shown-opening.length-name.length))}</span></p>
        <div className="pipa-review-actions">
          {shown<total ? <button type="button" onClick={()=>setShown(total)}>Show full introduction</button> :
            <button type="button" className="pipa-review-primary" disabled={leaving || finished} onClick={() => setLeaving(true)}>Let me show you around</button>}
          <button type="button" onClick={()=>open('welcome')}>Replay welcome</button>
          <button type="button" onClick={()=>open('advisor')}>Skip</button>
        </div>
      </div> : <div className={view === 'close' ? 'pipa-review-detail' : 'pipa-review-advisor'}>
        <LayeredPipa art={artwork} mode="advisor" reduced={reduced} />
        {view === 'advisor' && <><h2>P.I.P.A.</h2><p>AI ADVISOR</p></>}
      </div>}
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Review />);
