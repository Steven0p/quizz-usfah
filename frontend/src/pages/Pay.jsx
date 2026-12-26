import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faGift, faMoneyBillWave, faPlay, faRotate } from '@fortawesome/free-solid-svg-icons';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import moncashLogo from '../assets/pay/moncash.jpg';
import natcashLogo from '../assets/pay/natcash.png';
import { date } from '../format';
import { useAction, useLoad } from '../hooks';
import { t } from '../i18n';
import { Alert, Field, Loaded, Table } from '../ui';

const ORDER = 'kwiz.order';
const LOGOS = { moncash: moncashLogo, natcash: natcashLogo };

/** Chwazi mwayen peman an (MonCash, NatCash, USSD), ak enstriksyon ki mache ak chwa a. */
function MethodPicker({ methods, method, setMethod, phone, setPhone }) {
  const chosen = method || methods[0];
  return (
    <>
      {methods.length > 0 && (
        <fieldset className="mt-3">
          <legend className="mx-auto mb-2 text-sm font-semibold">{t.pay.method}</legend>
          <div className="grid grid-cols-2 gap-3">
            {methods.map((m) => {
              const logo = LOGOS[m.replace('_ussd', '')];
              return (
                <label key={m} className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-slate-200 bg-white p-2 transition hover:border-navy has-checked:border-navy has-checked:bg-navy/10 has-focus-visible:outline-2 has-focus-visible:outline-navy">
                  <input type="radio" name="method" value={m} className="sr-only"
                    checked={chosen === m} onChange={() => setMethod(m)} />
                  {logo
                    ? <img src={logo} alt={t.pay.methods[m] ?? m} className="h-12 w-full rounded-lg object-contain" />
                    : <span className="grid h-12 place-items-center font-semibold">{t.pay.methods[m] ?? m}</span>}
                  {m.endsWith('_ussd') && <span className="text-xs font-medium" aria-hidden="true">{t.pay.onPhone}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {chosen?.endsWith('_ussd') && (
        <Field label={t.pay.payPhone} hint={t.pay.payPhoneHint} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      )}
      {t.pay.steps[chosen] && <Alert>{t.pay.steps[chosen]}</Alert>}
    </>
  );
}

export function Pay() {
  const navigate = useNavigate();
  const state = useLoad(() => Promise.all([api.get('/config'), api.get('/payments')]));
  const { busy, error, run } = useAction();
  const [method, setMethod] = useState('');
  const [phone, setPhone] = useState('');

  // NatCash pa toujou retounen jwè a sou sit la: verifye dènye peman an poukont li
  const last = localStorage.getItem(ORDER);
  const waiting = Boolean(state.data?.[1].payments.some((p) => p.orderId === last && p.status === 'pending'));
  const reload = state.reload;
  useEffect(() => {
    if (!waiting) return undefined;
    let tries = 0;
    const check = async () => {
      try {
        if ((await api.post(`/payments/${last}/verify`)).status !== 'pending') reload();
      } catch { /* sèvè a ap reverifye chak minit */ }
    };
    const timer = setInterval(() => { if (++tries > 40) clearInterval(timer); else check(); }, 3000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [waiting, last, reload]);

  const pendingCount = state.data?.[1].payments.filter((p) => p.status === 'pending').length ?? 0;

  const buy = () => run(async () => {
    if (pendingCount > 0 && !window.confirm(t.pay.confirmRetry)) return;
    const [config] = state.data;
    const chosen = method || config.paymentMethods[0];
    const { orderId, redirectUrl } = await api.post('/payments', {
      ...(chosen && { method: chosen }), ...(chosen?.endsWith('_ussd') && phone && { phone }),
    });
    // MonCash pa retounen orderId nou an: nou kenbe l isit la
    localStorage.setItem(ORDER, orderId);
    if (!redirectUrl) navigate('/peman/retou'); // USSD: jwè a konfime sou telefòn li
    else if (redirectUrl.startsWith('/')) navigate(redirectUrl);
    else window.location.assign(redirectUrl);
  });
  const check = (orderId) => run(async () => {
    await api.post(`/payments/${orderId}/verify`);
    state.reload();
  });

  return (
    <Loaded state={state}>{([config, { payments, availableTests }]) => (
      <section>
        <h1>{t.pay.title}</h1>
        {availableTests > 0 && <>
          <Alert kind="success">{t.pay.available(availableTests)}</Alert>
          <Link className="btn-gold" to="/tes"><FontAwesomeIcon icon={faPlay} />{t.pay.go}</Link>
        </>}
        <div className="card my-3 text-center">
          <p className="text-4xl font-extrabold text-navy">{config.priceHtg} <span className="text-base">goud</span></p>
          <p className="muted text-sm">{t.pay.rules}</p>
          <MethodPicker methods={config.paymentMethods} method={method} setMethod={setMethod} phone={phone} setPhone={setPhone} />
          {pendingCount > 0 && !waiting && <Alert>{t.pay.pendingWarn(pendingCount)}</Alert>}
          <Alert error={error} />
          {waiting && <Alert>{t.pay.checking}</Alert>}
          <button className="btn-primary" disabled={busy} onClick={buy}><FontAwesomeIcon icon={faGift} />{t.pay.buy(config.priceHtg)}</button>
        </div>
        {payments.length > 0 && <>
          <h2>{t.pay.history}</h2>
          <Table head={[t.common.date, t.common.amount, t.common.status]} rows={payments.map((p) => ({
            key: p.orderId,
            cells: [date(p.createdAt), `${p.amount} goud`, p.status === 'pending'
              ? <>{t.pay.states.pending} <button className="btn-small ml-2" disabled={busy} onClick={() => check(p.orderId)}><FontAwesomeIcon icon={faRotate} />{t.pay.check}</button></>
              : `${t.pay.states[p.status]}${p.used ? ` · ${t.pay.used}` : ''}`],
          }))} />
        </>}
      </section>
    )}</Loaded>
  );
}

export function PayReturn() {
  // Plop Plop voye `refference_id` sou adrès retou a
  const [params] = useSearchParams();
  const orderId = params.get('refference_id') || localStorage.getItem(ORDER);
  const [status, setStatus] = useState(orderId ? 'checking' : 'none');
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // Founisè a ka pran kèk segonn: verifye jiska 5 fwa
  useEffect(() => {
    if (!orderId) return undefined;
    let live = true;
    let timer;
    const check = async (n) => {
      try {
        const r = await api.post(`/payments/${orderId}/verify`);
        if (!live) return;
        if (r.status === 'pending' && n < 20) timer = setTimeout(() => check(n + 1), 3000);
        else setStatus(r.status);
      } catch (e) {
        if (live) { setError(e); setStatus('pending'); }
      }
    };
    setStatus('checking');
    setError(null);
    check(1);
    return () => { live = false; clearTimeout(timer); };
  }, [orderId, attempt]);

  return (
    <section className="card text-center">
      <h1>{t.pay.title}</h1>
      <Alert error={error} />
      {status === 'checking' && <p>{t.pay.checking}</p>}
      {status === 'none' && <p>{t.pay.none}</p>}
      {status === 'confirmed' && <><Alert kind="success">{t.pay.confirmed}</Alert><Link className="btn-gold" to="/tes"><FontAwesomeIcon icon={faPlay} />{t.pay.go}</Link></>}
      {status === 'pending' && <><Alert>{t.pay.pending}</Alert><button className="btn-primary" onClick={() => setAttempt((a) => a + 1)}><FontAwesomeIcon icon={faRotate} />{t.pay.check}</button></>}
      <p><Link to="/peman">{t.pay.history}</Link></p>
    </section>
  );
}

/** Repase yon tès pou pri redui a (ofri yon sèl fwa apre yon tès ki te koute pri plen) */
export function RetryPay() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const state = useLoad(() => Promise.all([api.get('/config'), api.get(`/attempts/${attemptId}/review`)]), [attemptId]);
  const { busy, error, run } = useAction();
  const [method, setMethod] = useState('');
  const [phone, setPhone] = useState('');

  const buy = () => run(async () => {
    const [config] = state.data;
    const chosen = method || config.paymentMethods[0];
    const { orderId, redirectUrl } = await api.post(`/attempts/${attemptId}/retry-payment`, {
      ...(chosen && { method: chosen }), ...(chosen?.endsWith('_ussd') && phone && { phone }),
    });
    localStorage.setItem(ORDER, orderId);
    if (!redirectUrl) navigate('/peman/retou');
    else if (redirectUrl.startsWith('/')) navigate(redirectUrl);
    else window.location.assign(redirectUrl);
  });

  return (
    <Loaded state={state}>{([config, review]) => {
      if (!review.retry) return <Navigate to="/klasman" replace />;
      return (
        <section>
          <h1>{t.pay.retryTitle}</h1>
          <div className="card my-3 text-center">
            <p className="text-4xl font-extrabold text-navy">{review.retry.priceHtg} <span className="text-base">goud</span></p>
            <p className="muted text-sm">{t.pay.retryRules}</p>
            <MethodPicker methods={config.paymentMethods} method={method} setMethod={setMethod} phone={phone} setPhone={setPhone} />
            <Alert error={error} />
            <button className="btn-gold" disabled={busy} onClick={buy}><FontAwesomeIcon icon={faGift} />{t.pay.buy(review.retry.priceHtg)}</button>
          </div>
        </section>
      );
    }}</Loaded>
  );
}

export function MockPay() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  return (
    <section className="card text-center">
      <h1>{t.pay.mockTitle}</h1>
      <Alert>{t.pay.mockLead}</Alert>
      <Alert error={error} />
      <button className="btn-primary" disabled={busy} onClick={() => run(async () => {
        await api.post(`/payments/${params.get('orderId')}/mock-pay`);
        navigate('/peman/retou', { replace: true });
      })}><FontAwesomeIcon icon={faMoneyBillWave} />{t.pay.mockPay}</button>
    </section>
  );
}
