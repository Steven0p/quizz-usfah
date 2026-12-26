import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck, faCircleInfo, faEye, faEyeSlash, faSnowflake, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { t } from './i18n';

const ALERT_ICONS = { info: faCircleInfo, error: faTriangleExclamation, success: faCircleCheck };

export const Alert = ({ error, children, kind = error ? 'error' : 'info' }) =>
  (error || children) ? (
    <p className={`alert-${kind} flex gap-2.5`} role="alert">
      <FontAwesomeIcon icon={ALERT_ICONS[kind]} className="mt-0.5" />
      <span>{error?.message ?? children}</span>
    </p>
  ) : null;

export const Spinner = () => (
  <div className="flex flex-col items-center gap-3 py-12 text-slate-500" role="status">
    <FontAwesomeIcon icon={faSnowflake} className="animate-spin text-3xl text-navy motion-reduce:animate-none" />
    <span className="text-sm">{t.common.loading}</span>
  </div>
);

export function Loaded({ state, children }) {
  if (state.error) {
    return <><Alert error={state.error} /><button className="btn-secondary" onClick={state.reload}>{t.common.retry}</button></>;
  }
  return state.data ? children(state.data) : <Spinner />;
}

export const Mark = () => <img className="mx-auto mb-3 size-28" src="/usfah.png" alt="Université Saint François d’Assise d’Haïti" width="112" height="112" />;

export function Field({ label, hint, type, ...props }) {
  const [show, setShow] = useState(false);
  const password = type === 'password';
  return (
    <label className="field">
      <span>{label}</span>
      <span className="relative block">
        <input {...props} type={password && show ? 'text' : type} className={password ? 'pr-28!' : undefined} />
        {password && (
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => setShow(!show)}
            className="absolute inset-y-0 right-0 flex items-center gap-1.5 px-3 text-xs font-bold text-navy">
            <FontAwesomeIcon icon={show ? faEyeSlash : faEye} />
            {show ? t.common.hide : t.common.show}
          </button>
        )}
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

export const Check = ({ children, ...props }) => (
  <label className="mb-3 flex items-start gap-3 text-sm">
    <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-navy" {...props} />
    <span>{children}</span>
  </label>
);

export const Empty = ({ children, action }) => (
  <div className="card my-3 text-center text-slate-500"><FontAwesomeIcon icon={faSnowflake} className="text-3xl text-slate-300" /><p>{children}</p>{action}</div>
);

// Sou telefòn chak ranje vin yon kat (`stack`); data-label bay non kolòn nan
export const Table = ({ head, rows, empty, action, stack = true }) => rows.length === 0 && empty
  ? <Empty action={action}>{empty}</Empty>
  : (
    <div className={`table-wrap${stack ? ' stack' : ''}`}>
      <table>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ key, cells, mark }) => (
          <tr key={key} className={mark ? 'highlight' : undefined}>{cells.map((c, i) => <td key={i} data-label={head[i]}>{c}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
