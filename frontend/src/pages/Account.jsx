import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck, faGift, faPaperPlane, faRightToBracket, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { useAction, useLoad } from '../hooks';
import { t } from '../i18n';
import { Alert, Check, Field, Mark } from '../ui';

function useForm(initial) {
  const [values, setValues] = useState(initial);
  const bind = (name) => ({
    name,
    value: values[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return [values, bind];
}

const submit = (run, fn) => (e) => { e.preventDefault(); run(fn); };
const codeProps = { inputMode: 'numeric', pattern: '\\d{6}', maxLength: 6, autoComplete: 'one-time-code', required: true };
const phoneProps = { type: 'tel', autoComplete: 'tel', placeholder: '3700 0000', required: true };

function VerifyPhone({ phone }) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [v, bind] = useForm({ code: '' });
  const { busy, error, run } = useAction();
  return (
    <form className="auth-card" onSubmit={submit(run, async () => {
      signIn(await api.post('/auth/verify-phone', { phone, code: v.code }));
      navigate('/tes');
    })}>
      <Mark />
      <h1>{t.auth.verify}</h1>
      <p className="muted text-center">{t.auth.sent}</p>
      <Field label={t.common.code} {...codeProps} {...bind('code')} />
      <Alert error={error} />
      <button className="btn-primary" disabled={busy}><FontAwesomeIcon icon={faCircleCheck} />{t.auth.verify}</button>
      <button type="button" className="btn-link" onClick={() => run(() => api.post('/auth/resend-code', { phone }))}>{t.auth.resend}</button>
    </form>
  );
}

export function Register() {
  const [v, bind] = useForm({ name: '', phone: '', email: '', password: '', acceptRules: false, isAdult: false });
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  const { user } = useAuth();
  const config = useLoad(() => api.get('/config'));
  if (user) return <Navigate to="/tes" replace />;
  if (sent) return <VerifyPhone phone={v.phone} />;
  return (
    <form className="auth-card" onSubmit={submit(run, async () => { await api.post('/auth/register', v); setSent(true); })}>
      <Mark />
      <h1>{t.auth.register}</h1>
      {config.data && (
        <p className="mb-4 rounded-xl bg-gold-soft px-4 py-3 text-center text-sm font-semibold text-navy">
          <FontAwesomeIcon icon={faGift} className="mr-2" />{t.auth.pitch(config.data.prizeHtg.toLocaleString('fr-FR'))}
        </p>
      )}
      <Field label={t.common.name} autoComplete="name" minLength={2} maxLength={80} required {...bind('name')} />
      <Field label={t.common.phone} {...phoneProps} {...bind('phone')} />
      <Field label={t.common.email} hint={t.auth.emailHint} type="email" autoComplete="email" maxLength={190} required {...bind('email')} />
      <Field label={t.common.password} hint={t.auth.passwordHint} type="password" autoComplete="new-password" minLength={8} required {...bind('password')} />
      <Check required checked={v.isAdult} {...bind('isAdult')}>{t.auth.adult}</Check>
      <Check required checked={v.acceptRules} {...bind('acceptRules')}>
        {t.auth.accept} (<Link to="/regleman" target="_blank">{t.nav.rules}</Link>)
      </Check>
      <Alert error={error} />
      <button className="btn-primary" disabled={busy}><FontAwesomeIcon icon={faUserPlus} />{t.auth.register}</button>
      <p className="text-center text-sm">{t.auth.haveAccount} <Link to="/koneksyon">{t.auth.login}</Link></p>
    </form>
  );
}

export function Login() {
  const { user, signIn } = useAuth();
  const location = useLocation();
  const [v, bind] = useForm({ identifier: '', password: '' });
  const [step, setStep] = useState(null); // 'verify'
  const { busy, error, run } = useAction();

  if (user) {
    const staff = user.role !== 'player';
    const from = location.state?.from === '/' ? null : location.state?.from;
    return <Navigate to={from ?? (staff ? '/admin' : '/tes')} replace />;
  }
  if (step === 'verify') return <VerifyLogin identifier={v.identifier} />;

  return (
    <form className="auth-card" onSubmit={submit(run, async () => {
      try {
        signIn(await api.post('/auth/login', { identifier: v.identifier, password: v.password }));
      } catch (e) {
        if (e.code === 'PHONE_NOT_VERIFIED') return setStep('verify');
        throw e;
      }
    })}>
      <Mark />
      <h1>{t.auth.login}</h1>
      <Field label={t.auth.identifier} autoComplete="username" required {...bind('identifier')} />
      <Field label={t.common.password} type="password" autoComplete="current-password" required {...bind('password')} />
      <Alert error={error} />
      <button className="btn-primary" disabled={busy}><FontAwesomeIcon icon={faRightToBracket} />{t.auth.login}</button>
      <p className="text-center text-sm"><Link to="/bliye-modpas">{t.auth.forgot}</Link></p>
      <p className="text-center text-sm">{t.auth.noAccount} <Link to="/enskripsyon">{t.auth.register}</Link></p>
    </form>
  );
}

/** Kont ki poko verifye: ak imèl nou pa gen telefòn lan, ki mande pou verifikasyon an. */
function VerifyLogin({ identifier }) {
  if (!identifier.includes('@')) return <VerifyPhone phone={identifier} />;
  return (
    <div className="auth-card">
      <Alert>{t.auth.verifyWithPhone}</Alert>
      <Link className="btn-primary" to="/enskripsyon">{t.auth.register}</Link>
    </div>
  );
}

export function Forgot() {
  const [v, bind] = useForm({ phone: '', code: '', password: '' });
  const [step, setStep] = useState(1);
  const { busy, error, run } = useAction();
  if (step === 3) return <><Alert>{t.auth.changed}</Alert><Link className="btn-primary" to="/koneksyon">{t.auth.login}</Link></>;
  return (
    <form className="auth-card" onSubmit={submit(run, async () => {
      if (step === 1) await api.post('/auth/forgot-password', { phone: v.phone });
      else await api.post('/auth/reset-password', v);
      setStep(step + 1);
    })}>
      <Mark />
      <h1>{t.auth.reset}</h1>
      <Field label={t.common.phone} {...phoneProps} readOnly={step === 2} {...bind('phone')} />
      {step === 2 && <>
        <Alert>{t.auth.sent}</Alert>
        <Field label={t.common.code} {...codeProps} {...bind('code')} />
        <Field label={t.auth.reset} hint={t.auth.passwordHint} type="password" autoComplete="new-password" minLength={8} required {...bind('password')} />
      </>}
      <Alert error={error} />
      <button className="btn-primary" disabled={busy}><FontAwesomeIcon icon={faPaperPlane} />{step === 1 ? t.auth.sendCode : t.common.save}</button>
    </form>
  );
}
