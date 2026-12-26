import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faClockRotateLeft, faHouse, faPlay, faRankingStar, faRightToBracket, faShieldHalved, faSnowflake, faTrophy, faUser, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from './auth';
import { t } from './i18n';
import { isNoel } from './season';

export const STAFF = ['editor', 'admin'];

function useLinks() {
  const { user } = useAuth();
  const staff = user && STAFF.includes(user.role);
  if (!user) {
    return [
      ['/enskripsyon', faUserPlus, t.nav.register],
      ['/koneksyon', faRightToBracket, t.nav.login],
    ];
  }
  return [
    ['/', faHouse, t.nav.home, true],
    !staff && ['/tes', faPlay, t.nav.play],
    ['/klasman', faRankingStar, t.nav.ranking],
    staff && ['/gayan', faTrophy, t.nav.winners],
    !staff && ['/istorik', faClockRotateLeft, t.nav.history],
    staff && ['/admin', faShieldHalved, t.nav.admin],
    ['/pwofil', faUser, t.nav.profile],
  ].filter(Boolean);
}

export function Header({ snow, onSnow }) {
  const links = useLinks();
  return (
    <header className="sticky top-0 z-20 bg-navy text-white shadow-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2 no-underline"><img src="/usfah.png" alt="" width="40" height="40" className="size-10 rounded-full bg-white" /><span className="text-lg font-extrabold text-white">USFAH-Kwiz</span></Link>
        {isNoel && (
          <button type="button" onClick={onSnow} aria-pressed={snow} title={snow ? t.season.snowOff : t.season.snowOn} aria-label={snow ? t.season.snowOff : t.season.snowOn}
            className={`ml-auto grid size-10 place-items-center rounded-full hover:bg-white/10 ${snow ? 'text-white' : 'text-white/40'}`}>
            <FontAwesomeIcon icon={faSnowflake} />
          </button>
        )}
        <nav className="hidden gap-1 md:flex">
          {links.filter(([to]) => to !== '/').map(([to, icon, label]) => (
            <NavLink key={to} to={to} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-semibold transition ${isActive ? 'bg-white/15 text-gold' : 'hover:bg-white/10'}`}><FontAwesomeIcon icon={icon} className="mr-1.5" />{label}</NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}

/** Sou telefòn: navigasyon anba ekran an, kote pous la rive. */
export function BottomBar() {
  const links = useLinks();
  return (
    <nav className="bottom-bar fixed inset-x-0 bottom-0 z-20 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {links.map(([to, icon, label, end]) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-navy' : 'text-slate-400'}`}>
          <FontAwesomeIcon icon={icon} className="text-xl" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
