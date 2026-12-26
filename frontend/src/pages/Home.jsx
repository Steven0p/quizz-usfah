import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faGift, faMoneyBillWave, faPlay, faRankingStar, faStopwatch, faTrophy, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { useLoad } from '../hooks';
import { t } from '../i18n';
import { Greeting } from '../season';
import { Alert, Loaded } from '../ui';

const STEP_ICONS = [faUserPlus, faMoneyBillWave, faStopwatch];
const fmt = (n) => n.toLocaleString('fr-FR');

export function Home() {
  const { user } = useAuth();
  const config = useLoad(() => api.get('/config'));
  return (
    <Loaded state={config}>{(c) => (
      <div className="wide">
        <Greeting />
        <div className="grid gap-x-8 lg:grid-cols-[3fr_2fr] lg:items-start">
        <section className="hero rounded-3xl bg-linear-to-br from-navy to-navy-dark px-4 py-8 text-center sm:px-8 lg:py-12 text-white shadow-lg">
          <p className="text-xs font-bold tracking-widest text-white/70 uppercase"><FontAwesomeIcon icon={faGift} className="mr-2 text-gold" />{t.home.prize}</p>
          <p className="my-1 text-5xl font-extrabold min-[360px]:text-6xl lg:text-7xl text-gold">{fmt(c.prizeHtg)} <span className="text-xl">goud</span></p>
          <h1 className="mt-3 text-white">{t.home.title}</h1>
          <p className="text-white/80">{t.home.lead(fmt(c.prizeHtg))}</p>
          <Link className="btn-gold mt-5" to="/tes"><FontAwesomeIcon icon={faPlay} />{t.home.start}</Link>
          {!user && <Link className="btn border-2 border-white/30 hover:border-white" to="/enskripsyon"><FontAwesomeIcon icon={faUserPlus} />{t.home.register}</Link>}
          <p className="mt-3 text-sm text-white/70">{t.home.facts(c.questions, c.secondsPerQuestion, c.priceHtg)}</p>
        </section>
        <div>
        <h2 className="lg:mt-0!">{t.home.how}</h2>
        <ol className="space-y-3">
          {t.home.steps.map(([title, text], i) => (
            <li key={title} className="card flex gap-4 p-4!">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gold-soft font-extrabold text-navy"><FontAwesomeIcon icon={STEP_ICONS[i]} /></span>
              <span><b className="block text-navy">{title}</b><span className="muted text-sm">{text}</span></span>
            </li>
          ))}
        </ol>
        <div className="mt-4 grid gap-x-3 sm:grid-cols-2 lg:grid-cols-1">
          <Link className="btn-secondary" to="/klasman"><FontAwesomeIcon icon={faRankingStar} />{t.home.rank}</Link>
          <Link className="btn-secondary" to="/gayan"><FontAwesomeIcon icon={faTrophy} />{t.home.winners}</Link>
        </div>
        </div>
        </div>
      </div>
    )}</Loaded>
  );
}

export function Rules() {
  const config = useLoad(() => api.get('/config'));
  return (
    <Loaded state={config}>{(c) => (
      <section className="card">
        <h1>{t.rules.title}</h1>
        <Alert>{t.rules.draft}</Alert>
        <ol className="mt-4 list-decimal space-y-3 pl-5 marker:font-bold marker:text-navy">{t.rules.items(c).map((r) => <li key={r}>{r}</li>)}</ol>
      </section>
    )}</Loaded>
  );
}
