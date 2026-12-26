import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBan, faFileCsv, faFlag, faMoneyBillWave, faPaperPlane, faRotate, faRotateLeft, faUnlock, faUserSlash, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { api, download } from '../../api';
import { useAuth } from '../../auth';
import { currentMonth, date, duration } from '../../format';
import { useAction, useLoad } from '../../hooks';
import { t } from '../../i18n';
import { Alert, Field, Loaded, Table } from '../../ui';
import { Pager } from './Pager';

function useList(path, key) {
  const [page, setPage] = useState(1);
  const state = useLoad(() => api.get(`${path}?page=${page}`).then((r) => r[key]), [page]);
  const action = useAction();
  const act = (fn) => action.run(async () => { await fn(); state.reload(); });
  return { state, page, setPage, act, busy: action.busy, error: action.error };
}

const Btn = ({ children, ...props }) => <button className="btn-small" {...props}>{children}</button>;
const ask = (question) => window.prompt(question)?.trim();

export function Users() {
  const { user: me } = useAuth();
  const list = useList('/admin/users', 'users');
  const patch = (u, body) => list.act(() => api.patch(`/admin/users/${u.id}`, body));
  return (
    <>
      <Alert error={list.error} />
      <Loaded state={list.state}>{(users) => (
        <>
          <Table head={[t.common.name, t.common.phone, t.admin.role, t.admin.flag, '']} rows={users.map((u) => ({
            key: u.id,
            mark: Boolean(u.flaggedReason),
            cells: [u.name, u.phone,
              <select value={u.role} disabled={u.id === me.id || list.busy} aria-label={t.admin.role}
                onChange={(e) => window.confirm(t.admin.sure) && patch(u, { role: e.target.value })}>
                {['player', 'editor', 'admin'].map((r) => <option key={r}>{r}</option>)}
              </select>,
              u.flaggedReason ?? '—',
              u.id !== me.id && <>
                <Btn disabled={list.busy} onClick={() => patch(u, { blocked: !u.blocked })}><FontAwesomeIcon icon={u.blocked ? faUnlock : faBan} />{u.blocked ? t.admin.unblock : t.admin.block}</Btn>
                <Btn disabled={list.busy} onClick={() => {
                  if (u.flaggedReason) return patch(u, { flaggedReason: null });
                  const reason = ask(t.admin.reason);
                  return reason && patch(u, { flaggedReason: reason });
                }}><FontAwesomeIcon icon={faFlag} />{u.flaggedReason ? t.admin.clearFlag : t.admin.flag}</Btn>
              </>],
          }))} />
          <Pager {...list} count={users.length} />
        </>
      )}</Loaded>
    </>
  );
}

export function Payments() {
  const list = useList('/admin/payments', 'payments');
  const summary = useLoad(() => api.get('/admin/payments/summary'));
  return (
    <>
      <Loaded state={summary}>{(s) => (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="card p-4!">
            <p className="m-0 text-sm text-slate-500">{t.admin.revenueMonth}</p>
            <p className="m-0 text-2xl font-extrabold text-navy">{s.monthTotal} goud</p>
            <p className="m-0 text-xs text-slate-500">{t.admin.payCount(s.monthCount)}</p>
          </div>
          <div className="card p-4!">
            <p className="m-0 text-sm text-slate-500">{t.admin.revenueAllTime}</p>
            <p className="m-0 text-2xl font-extrabold text-navy">{s.allTimeTotal} goud</p>
            <p className="m-0 text-xs text-slate-500">{t.admin.payCount(s.allTimeCount)}</p>
          </div>
        </div>
      )}</Loaded>
      <p><Btn onClick={() => list.act(() => download('/admin/reports/payments.csv', 'peman.csv'))}><FontAwesomeIcon icon={faFileCsv} />{t.admin.export}</Btn></p>
      <Alert error={list.error} />
      <Loaded state={list.state}>{(payments) => (
        <>
          <Table head={[t.common.date, t.common.name, t.common.amount, t.common.status, '']} rows={payments.map((p) => ({
            key: p.id,
            cells: [date(p.created_at), p.name, `${p.amount_htg} goud`, t.pay.states[p.status],
              p.status === 'confirmed' && <Btn disabled={list.busy} onClick={() => {
                const reason = ask(t.admin.reason);
                if (reason) list.act(() => api.post(`/admin/payments/${p.id}/refund`, { reason }));
              }}><FontAwesomeIcon icon={faRotateLeft} />{t.admin.refund}</Btn>],
          }))} />
          <Pager {...list} count={payments.length} />
        </>
      )}</Loaded>
    </>
  );
}

export function Attempts() {
  const list = useList('/admin/attempts', 'attempts');
  return (
    <>
      <Alert error={list.error} />
      <Loaded state={list.state}>{(attempts) => (
        <>
          <Table head={[t.common.date, t.common.name, t.common.score, t.common.time, t.common.status, '']} rows={attempts.map((a) => ({
            key: a.id,
            cells: [date(a.started_at), a.name, a.score, duration(a.duration_ms), a.status,
              a.status !== 'void' && <Btn disabled={list.busy} onClick={() => {
                const reason = ask(t.admin.reason);
                if (reason) list.act(() => api.post(`/admin/attempts/${a.id}/void`, { reason }));
              }}><FontAwesomeIcon icon={faXmark} />{t.admin.void}</Btn>],
          }))} />
          <Pager {...list} count={attempts.length} />
        </>
      )}</Loaded>
    </>
  );
}

export function Winners() {
  const list = useList('/admin/winners', 'winners');
  const [month, setMonth] = useState(currentMonth());
  const [notice, setNotice] = useState('');
  const showResult = (r) => setNotice(`${t.admin.payoutResult[r.payout]}${r.message ? ` (${r.message})` : ''}`);
  const sendPrize = (w) => {
    const method = ask(t.admin.payoutMethod)?.toLowerCase();
    if (!method || !window.confirm(t.admin.payoutSure(w.prize_htg, w.name, w.phone, method))) return;
    list.act(async () => {
      await api.post('/admin/payout-code');
      const code = ask(t.admin.payoutCode);
      if (code) showResult(await api.post(`/admin/winners/${w.id}/payout`, { method, code }));
    });
  };
  const act = (w, action, field, question) => {
    const value = ask(question);
    if (value) list.act(() => api.post(`/admin/winners/${w.id}/${action}`, { [field]: value }));
  };
  return (
    <>
      <Field label={t.common.month} type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      <p><Btn onClick={() => list.act(() => download(`/admin/reports/leaderboard.csv?month=${month}`, `klasman-${month}.csv`))}><FontAwesomeIcon icon={faFileCsv} />{t.admin.export} · {t.ranking.title}</Btn></p>
      <Alert error={list.error} />
      {notice && <Alert>{notice}</Alert>}
      <Loaded state={list.state}>{(winners) => (
        <Table empty={t.winners.empty} head={[t.common.month, t.ranking.rank, t.common.name, t.common.phone, t.common.status, '']} rows={winners.map((w) => ({
          key: w.id,
          mark: Boolean(w.flagged_reason),
          cells: [w.month_key, w.rank_no, w.flagged_reason ? `${w.name} (${w.flagged_reason})` : w.name, w.phone, w.status,
            w.status === 'pending' && (w.payout_status === 'pending'
              ? <Btn disabled={list.busy} onClick={() => list.act(async () => showResult(await api.post(`/admin/winners/${w.id}/payout-check`)))}><FontAwesomeIcon icon={faRotate} />{t.admin.payoutCheck}</Btn>
              : <>
                <Btn disabled={list.busy} onClick={() => sendPrize(w)}><FontAwesomeIcon icon={faPaperPlane} />{t.admin.payout}</Btn>
                <Btn disabled={list.busy} onClick={() => act(w, 'pay', 'proof', t.admin.proof)}><FontAwesomeIcon icon={faMoneyBillWave} />{t.admin.pay}</Btn>
                <Btn disabled={list.busy} onClick={() => act(w, 'disqualify', 'reason', t.admin.reason)}><FontAwesomeIcon icon={faUserSlash} />{t.admin.disqualify}</Btn>
              </>)],
        }))} />
      )}</Loaded>
    </>
  );
}

export function Audit() {
  const list = useList('/admin/audit', 'entries');
  return (
    <Loaded state={list.state}>{(entries) => (
      <>
        <Table head={[t.common.date, t.admin.actor, t.admin.action, t.admin.target]} rows={entries.map((e) => ({
          key: e.id, cells: [date(e.created_at), e.actor_id ?? '—', e.action, `${e.entity} ${e.entity_id}`],
        }))} />
        <Pager {...list} count={entries.length} />
      </>
    )}</Loaded>
  );
}
