import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faClockRotateLeft, faPlay, faRankingStar, faTrophy } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { currentMonth, date, duration } from '../format';
import { useLoad } from '../hooks';
import { t } from '../i18n';
import { Field, Loaded, Table } from '../ui';

const MEDALS = ['bg-gold text-navy-dark', 'bg-slate-300 text-slate-800', 'bg-amber-700 text-white'];
const Rank = ({ n }) => <span className={`grid size-7 place-items-center rounded-full text-xs font-bold ${MEDALS[n - 1] ?? 'bg-slate-100'}`}>{n}</span>;
const Title = ({ icon, children }) => <h1><FontAwesomeIcon icon={icon} className="mr-2.5 text-gold" />{children}</h1>;

export function Leaderboard() {
  const [month, setMonth] = useState(currentMonth());
  const state = useLoad(() => api.get(`/leaderboard?month=${month}`), [month]);
  return (
    <section>
      <Title icon={faRankingStar}>{t.ranking.title}</Title>
      <Field label={t.common.month} type="month" value={month} max={currentMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      <Loaded state={state}>{({ ranking }) => (
        <Table stack={false} empty={t.ranking.empty} head={[t.ranking.rank, t.ranking.player, t.common.score, t.common.time]}
          rows={ranking.map((r) => ({ key: r.rank, mark: r.rank === 1, cells: [<Rank n={r.rank} />, <b>{r.name}</b>, <b className="text-navy">{r.score}</b>, duration(r.durationMs)] }))} />
      )}</Loaded>
    </section>
  );
}

export function Winners() {
  const state = useLoad(() => api.get('/winners'));
  return (
    <section>
      <Title icon={faTrophy}>{t.winners.title}</Title>
      <Loaded state={state}>{({ winners }) => (
        <Table empty={t.winners.empty} head={[t.common.month, t.ranking.player, t.common.amount, t.common.status]}
          rows={winners.map((w) => ({ key: w.month, cells: [w.month, w.name, `${w.prizeHtg} goud`, w.paid ? t.winners.paid : t.winners.pending] }))} />
      )}</Loaded>
    </section>
  );
}

export function History() {
  const state = useLoad(() => api.get('/attempts'));
  return (
    <section>
      <Title icon={faClockRotateLeft}>{t.history.title}</Title>
      <Loaded state={state}>{({ attempts, rank }) => (
        <>
          {rank && <p>{t.quiz.rank(rank)}</p>}
          <Table empty={t.history.empty} action={<Link className="btn-gold" to="/tes"><FontAwesomeIcon icon={faPlay} />{t.home.start}</Link>} head={[t.common.date, t.common.score, t.common.time, t.common.status]}
            rows={attempts.map((a) => ({ key: a.id, cells: [date(a.finishedAt), a.score, duration(a.durationMs), t.history.states[a.status]] }))} />
        </>
      )}</Loaded>
    </section>
  );
}
