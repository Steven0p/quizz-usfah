import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCandyCane, faGifts, faHollyBerry, faSnowflake, faTree } from '@fortawesome/free-solid-svg-icons';
import { t } from './i18n';

// Tèm Nwèl: 1 desanm rive 6 janvye (lè Pòtoprens). VITE_SEASON=noel fòse l, VITE_SEASON=off fèmen l.
const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Port-au-Prince' })
  .format(new Date()).split('-').map(Number);
const forced = import.meta.env.VITE_SEASON;
export const isNoel = forced === 'noel' || (forced !== 'off' && (month === 12 || (month === 1 && day <= 6)));
const newYear = month === 12 ? year + 1 : year;

export function applySeason() {
  if (!isNoel) return;
  document.documentElement.dataset.season = 'noel';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#14532d');
}

const FLAKES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 37 + 7) % 100}%`,
  delay: `${-((i * 13) % 17)}s`,
  duration: `${11 + (i % 6) * 2}s`,
  size: `${0.6 + (i % 4) * 0.2}rem`,
}));

const KEY = 'kwiz.snow';

/** Bouton pou moun ki pa vle nèj la. */
export function useSnow() {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) !== 'off');
  return [on, () => setOn((v) => { localStorage.setItem(KEY, v ? 'off' : 'on'); return !v; })];
}

export function Snow({ on }) {
  // Pa gen nèj pandan tès la (pa gen distraksyon) ni sou tablo admin yo
  const { pathname } = useLocation();
  if (!isNoel || !on || pathname === '/tes' || pathname.startsWith('/admin')) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden motion-reduce:hidden" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span key={i} className="snowflake" style={{ left: f.left, animationDelay: f.delay, animationDuration: f.duration, fontSize: f.size }}>
          <FontAwesomeIcon icon={faSnowflake} />
        </span>
      ))}
    </div>
  );
}

export const Garland = () => isNoel && (
  <div className="garland flex justify-between overflow-hidden bg-festive px-3 py-1 text-xs text-white/90" aria-hidden="true">
    {Array.from({ length: 24 }, (_, i) => (
      <FontAwesomeIcon key={i} icon={[faTree, faHollyBerry, faSnowflake, faCandyCane][i % 4]} className="mx-1.5" />
    ))}
  </div>
);

export const Greeting = () => isNoel && (
  <p className="mb-4 flex items-center justify-center gap-2 rounded-2xl bg-festive px-4 py-3 text-center text-sm font-bold text-white shadow-sm">
    <FontAwesomeIcon icon={faTree} className="text-lg" />
    {t.season.greeting(newYear)}
    <FontAwesomeIcon icon={faGifts} className="text-lg text-gold" />
  </p>
);
