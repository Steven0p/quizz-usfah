import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faGifts, faPlay, faRankingStar, faRotate, faStopwatch, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { quizText, t } from '../i18n';
import { Alert, Spinner } from '../ui';

const LETTERS = ['A', 'B', 'C', 'D'];
const LANGS = { ht: 'Kreyòl', fr: 'Français' };
const FEEDBACK_MS = 900;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function Quiz() {
  const { user } = useAuth();
  const [view, setView] = useState(null); // null = ap chaje
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const [rank, setRank] = useState(null);
  const [review, setReview] = useState(null);
  const [seconds, setSeconds] = useState(20);
  const [lang, setLang] = useState(() => (localStorage.getItem('quizLang') === 'fr' ? 'fr' : 'ht'));
  const [feedback, setFeedback] = useState(null); // { choice, correct } — jis pou sa jwè a te chwazi a
  const endsAt = useRef(0);
  const sending = useRef(false);

  const chooseLang = (value) => { setLang(value); localStorage.setItem('quizLang', value); };

  const show = useCallback((next) => {
    setFeedback(null);
    if (next.lang) setLang(next.lang); // tès ki deja ouvè a kenbe lang li
    if (next.status === 'in_progress') {
      endsAt.current = Date.now() + next.secondsLeft * 1000;
      setLeft(next.secondsLeft);
    }
    setView(next);
  }, []);

  const call = useCallback(async (fn) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      show(await fn());
    } catch (e) {
      if (e.code === 'NO_ATTEMPT') setView({ status: 'ready' });
      else setError(e);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [show]);

  useEffect(() => { api.get('/config').then((c) => setSeconds(c.secondsPerQuestion), () => {}); }, []);

  // Retounen nan tès ki ouvè a, si genyen
  const resume = useCallback(() => call(() => api.get('/attempts/current')), [call]);
  useEffect(() => { if (user.role === 'player') resume(); }, [resume, user.role]);

  const answer = useCallback((choice) => call(async () => {
    const result = await api.post('/attempts/current/answer', { position: view.position, choice });
    if (typeof result.wasCorrect === 'boolean') {
      setFeedback({ choice, correct: result.wasCorrect });
      await sleep(FEEDBACK_MS);
    }
    return result;
  }), [call, view?.position]);

  // Kwonomèt afiche a; se sèvè a ki deside vre
  useEffect(() => {
    if (view?.status !== 'in_progress') return undefined;
    let sent = false;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !sent && !sending.current) { sent = true; answer(null); }
    }, 250);
    return () => clearInterval(timer);
  }, [view, answer]);

  useEffect(() => {
    if (view?.status === 'finished') {
      api.get('/attempts').then((r) => setRank(r.rank), () => {});
      api.get(`/attempts/${view.attemptId}/review`).then(setReview, () => {});
    }
  }, [view?.status, view?.attemptId]);

  // Klavye: A–D oswa 1–4
  useEffect(() => {
    if (view?.status !== 'in_progress') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const i = 'abcd'.indexOf(e.key.toLowerCase());
      const choice = i >= 0 ? i : '1234'.indexOf(e.key);
      if (choice >= 0 && e.key.length === 1) answer(choice);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, answer]);

  if (user.role !== 'player') return <Navigate to="/admin" replace />;

  const retry = error && <><Alert error={error} /><button className="btn-secondary" onClick={resume}><FontAwesomeIcon icon={faRotate} />{t.common.retry}</button></>;
  if (!view) return retry || <Spinner />;

  if (view.status === 'ready') return <Ready busy={busy} error={error} lang={lang} setLang={chooseLang} start={() => call(() => api.post('/attempts', { lang }))} />;

  const q = quizText[lang];

  if (view.status === 'finished') {
    return (
      <section className="card text-center" lang={lang}>
        <FontAwesomeIcon icon={faGifts} className="mb-3 text-4xl text-gold" />
        <h1>{q.done}</h1>
        <p className="muted">{q.yourScore}</p>
        <p className="mx-auto my-4 grid size-40 place-items-center rounded-full border-8 border-gold text-5xl font-extrabold text-navy">{view.score}</p>
        {rank && <p className="font-semibold">{q.rank(rank)}</p>}

        {review?.retry && (
          <div className="card my-4 bg-gold-soft">
            <p className="font-semibold">{q.retryOffer(review.retry.priceHtg)}</p>
            <Link className="btn-gold" to={`/peman/repase/${view.attemptId}`}>
              <FontAwesomeIcon icon={faRotate} />{t.pay.buy(review.retry.priceHtg)}
            </Link>
          </div>
        )}

        <Link className="btn-primary" to="/klasman"><FontAwesomeIcon icon={faRankingStar} />{t.nav.ranking}</Link>
        <Link className="btn-secondary" to="/peman"><FontAwesomeIcon icon={faPlay} />{t.home.start}</Link>

        {review && (
          <div className="mt-6 text-left">
            <h2>{q.reviewTitle}</h2>
            <ul className="grid gap-2">
              {review.questions.map((r) => (
                <li key={r.position}
                  className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${r.correct ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-xs font-bold text-slate-500">{r.position}</span>
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {r.question}
                    {!r.correct && <span className="muted mt-1 block text-xs">{r.yourAnswer ? q.yourAnswer(r.yourAnswer) : q.noAnswer}</span>}
                  </span>
                  <FontAwesomeIcon icon={r.correct ? faCheck : faXmark} className={`mt-0.5 shrink-0 ${r.correct ? 'text-emerald-600' : 'text-red-700'}`} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  const low = left <= 5;
  const timePct = Math.min(100, (left / seconds) * 100);
  const qPct = ((view.position - 1) / view.total) * 100;
  return (
    <section className="quiz" lang={lang}>
      <div className="quiz-shell relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="quiz-accent h-1.5 bg-linear-to-r from-navy via-gold to-navy" aria-hidden="true" />
        <div className="quiz-body p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">{q.question(view.position, view.total)}</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${qPct}%` }} />
              </div>
            </div>
            <span className={`relative grid size-18 shrink-0 place-items-center rounded-full ${low ? 'text-red-700' : 'text-navy'}`} role="timer">
              {low && <span className="absolute inset-0 animate-ping rounded-full bg-red-600/20" aria-hidden="true" />}
              <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx="18" cy="18" r="16" fill="none" className="stroke-slate-200" strokeWidth="3" />
                <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" pathLength="100"
                  strokeDasharray={`${timePct} 100`} className="transition-[stroke-dasharray] duration-1000 ease-linear motion-reduce:transition-none" />
              </svg>
              <span className="text-2xl font-extrabold tabular-nums">{left}</span>
              <span className="sr-only">{q.seconds}</span>
            </span>
          </div>
          <progress className="sr-only" max={view.total} value={view.position - 1} />
          <h1 className="my-5 rounded-2xl bg-navy/5 px-5 py-6 text-center text-xl leading-snug font-extrabold text-navy wrap-anywhere sm:text-2xl">
            {view.question}
          </h1>
          {feedback && feedback.choice === null && <Alert kind="error">{q.timeUp}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            {view.options.map((o, i) => {
              const picked = feedback?.choice === i;
              return (
                <button key={`${view.position}-${i}`} disabled={busy} onClick={() => answer(i)}
                  className={`option group flex min-h-16 items-center gap-4 rounded-2xl border-2 px-4 py-3 text-left font-medium shadow-xs transition hover:-translate-y-0.5 hover:border-navy hover:shadow-md active:scale-[.98] disabled:translate-y-0 disabled:opacity-60 ${
                    picked ? (feedback.correct ? 'border-emerald-500 bg-emerald-50' : 'border-red-500 bg-red-50') : 'border-slate-200 bg-white'
                  }`}>
                  <b className="grid size-10 shrink-0 place-items-center rounded-xl bg-navy/10 text-navy transition-colors group-hover:bg-navy group-hover:text-white group-active:bg-navy-dark">{LETTERS[i]}</b>
                  <span className="min-w-0 flex-1 wrap-anywhere">{o}</span>
                  {picked && (
                    <FontAwesomeIcon icon={feedback.correct ? faCheck : faXmark}
                      className={`shrink-0 text-xl ${feedback.correct ? 'text-emerald-600' : 'text-red-700'}`} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <p className="muted mt-3 hidden text-center text-xs md:block">{q.keys}</p>
      {retry}
    </section>
  );
}

function Ready({ start, busy, error, lang, setLang }) {
  const q = quizText[lang];
  const [info, setInfo] = useState(null);
  useEffect(() => {
    Promise.all([api.get('/config'), api.get('/payments')]).then(
      ([config, p]) => setInfo({ ...config, available: p.availableTests }), () => setInfo(false),
    );
  }, []);
  if (info === null) return <Spinner />;
  if (info && !info.available) return <Navigate to="/peman" replace />;
  return (
    <section className="card text-center" lang={lang}>
      <h1>{q.title}</h1>
      {info && <p>{q.intro(info.questions, info.secondsPerQuestion)}</p>}
      <fieldset className="my-4">
        <legend className="mx-auto mb-2 font-semibold">{q.chooseLang}</legend>
        <div className="flex justify-center gap-3">
          {Object.entries(LANGS).map(([key, label]) => (
            <label key={key} lang={key} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-slate-200 px-5 py-3 font-medium has-checked:border-navy has-checked:bg-navy/10">
              <input type="radio" name="lang" value={key} checked={lang === key} onChange={() => setLang(key)} />{label}
            </label>
          ))}
        </div>
      </fieldset>
      <Alert error={error} />
      <button className="btn-gold" disabled={busy} onClick={start}><FontAwesomeIcon icon={faStopwatch} />{q.start}</button>
    </section>
  );
}
