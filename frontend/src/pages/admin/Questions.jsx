import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faFileImport, faFloppyDisk, faMinus, faPen, faPlus, faSpinner, faWandMagicSparkles, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { api } from '../../api';
import { useAction, useLoad } from '../../hooks';
import { t } from '../../i18n';
import { Alert, Check, Field, Loaded, Table } from '../../ui';
import { Pager } from './Pager';

const LETTERS = ['A', 'B', 'C', 'D'];
const empty = { body: '', options: ['', '', '', ''], bodyFr: '', optionsFr: ['', '', '', ''], correctIndex: 0, difficulty: 'easy', category: '', active: true };

const SubjectSelect = ({ label, subjects, value, onChange }) => (
  <label className="field"><span>{label}</span>
    <select required value={subjects.includes(value) ? value : ''} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>{t.admin.chooseSubject}</option>
      {subjects.map((s) => <option key={s}>{s}</option>)}
    </select>
  </label>
);
const fromRow = (q) => ({
  id: q.id, body: q.body, options: [q.option_a, q.option_b, q.option_c, q.option_d],
  bodyFr: q.body_fr ?? '', optionsFr: [q.option_a_fr, q.option_b_fr, q.option_c_fr, q.option_d_fr].map((o) => o ?? ''),
  correctIndex: q.correct_index, difficulty: q.difficulty, category: q.category ?? '', active: Boolean(q.active),
});

function Editor({ initial, subjects, onDone, onCancel }) {
  const [q, setQ] = useState(initial);
  const { busy, error, run } = useAction();
  const set = (patch) => setQ((v) => ({ ...v, ...patch }));
  return (
    <form className="card mb-4" onSubmit={(e) => {
      e.preventDefault();
      const { id, ...body } = q;
      run(async () => {
        await (id ? api.patch(`/admin/questions/${id}`, body) : api.post('/admin/questions', body));
        onDone();
      });
    }}>
      <h2>{q.id ? t.admin.editQuestion : t.admin.newQuestion}</h2>
      <Field label={t.admin.body} required maxLength={500} value={q.body} onChange={(e) => set({ body: e.target.value })} />
      <div className="grid gap-x-4 sm:grid-cols-2">
      {q.options.map((o, i) => (
        <Field key={i} label={t.admin.option(LETTERS[i])} required maxLength={200} value={o}
          onChange={(e) => set({ options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} />
      ))}
      </div>
      <Field label={t.admin.bodyFr} lang="fr" required maxLength={500} value={q.bodyFr} onChange={(e) => set({ bodyFr: e.target.value })} />
      <div className="grid gap-x-4 sm:grid-cols-2">
      {q.optionsFr.map((o, i) => (
        <Field key={i} label={t.admin.optionFr(LETTERS[i])} lang="fr" required maxLength={200} value={o}
          onChange={(e) => set({ optionsFr: q.optionsFr.map((x, j) => (j === i ? e.target.value : x)) })} />
      ))}
      </div>
      <label className="field"><span>{t.admin.correct}</span>
        <select value={q.correctIndex} onChange={(e) => set({ correctIndex: Number(e.target.value) })}>
          {LETTERS.map((l, i) => <option key={l} value={i}>{l}</option>)}
        </select>
      </label>
      <label className="field"><span>{t.admin.difficulty}</span>
        <select value={q.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
          {Object.entries(t.admin.levels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <SubjectSelect label={t.admin.category} subjects={subjects} value={q.category} onChange={(category) => set({ category })} />
      <Check checked={q.active} onChange={(e) => set({ active: e.target.checked })}>{t.admin.active}</Check>
      <Alert error={error} />
      <button className="btn-primary" disabled={busy}><FontAwesomeIcon icon={faFloppyDisk} />{t.common.save}</button>
      <button type="button" className="btn-secondary" onClick={onCancel}><FontAwesomeIcon icon={faXmark} />{t.common.cancel}</button>
    </form>
  );
}

function Generator({ subjects, onDone }) {
  const [form, setForm] = useState({ topic: '', difficulty: 'easy', count: 5 });
  const [message, setMessage] = useState('');
  const { busy, error, run } = useAction();
  const set = (patch) => setForm((v) => ({ ...v, ...patch }));
  return (
    <form className="card mb-4" onSubmit={(e) => {
      e.preventDefault();
      setMessage('');
      run(async () => {
        const r = await api.post('/admin/questions/generate', { ...form, count: Number(form.count) });
        setMessage(t.admin.generated(r.created));
        onDone();
      });
    }}>
      <h2 className="mt-0!"><FontAwesomeIcon icon={faWandMagicSparkles} className="mr-2 text-gold" />{t.admin.ai}</h2>
      <div className="grid gap-x-4 md:grid-cols-[2fr_1fr_1fr]">
        <SubjectSelect label={t.admin.topic} subjects={subjects} value={form.topic} onChange={(topic) => set({ topic })} />
        <label className="field"><span>{t.admin.difficulty}</span>
          <select value={form.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
            {Object.entries(t.admin.levels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <Field label={t.admin.count} type="number" min={1} max={20} required value={form.count} onChange={(e) => set({ count: e.target.value })} />
      </div>
      {message && <Alert kind="success">{message}</Alert>}
      <Alert error={error} />
      <button className="btn-secondary" disabled={busy}>
        <FontAwesomeIcon icon={busy ? faSpinner : faWandMagicSparkles} spin={busy} />{busy ? t.admin.generating : t.admin.generate}
      </button>
    </form>
  );
}

export default function Questions() {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const state = useLoad(() => api.get(`/admin/questions?page=${page}`), [page]);
  const subjects = useLoad(() => api.get('/config')).data?.subjects ?? [];
  const { busy, error, run } = useAction();

  const importFile = (e) => {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;
    setMessage('');
    run(async () => {
      const r = await api.csv('/admin/questions/import', await file.text());
      setMessage(t.admin.imported(r.imported));
      state.reload();
    }).finally(() => { input.value = ''; });
  };

  return (
    <>
      {editing
        ? <Editor key={editing.id ?? 'new'} subjects={subjects} initial={editing} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); state.reload(); }} />
        : <button className="btn-primary mb-4 md:w-auto!" onClick={() => setEditing(empty)}><FontAwesomeIcon icon={faPlus} />{t.admin.newQuestion}</button>}
      <Generator subjects={subjects} onDone={() => { setPage(1); state.reload(); }} />
      <label className="field">
        <span><FontAwesomeIcon icon={faFileImport} className="mr-1.5" />{t.admin.import}</span>
        <input type="file" accept=".csv,text/csv" disabled={busy} onChange={importFile} />
        <small>question,a,b,c,d,correct,difficulty,category,question_fr,a_fr,b_fr,c_fr,d_fr</small>
      </label>
      {message && <Alert kind="success">{message}</Alert>}
      <Alert error={error} />
      {error?.details && <p>{t.admin.badLines} {error.details.map((d) => `${d.line} (${d.field})`).join(', ')}</p>}
      <Loaded state={state}>{({ questions }) => (
        <>
          <Table head={[t.admin.body, t.admin.category, t.admin.difficulty, t.admin.active, '']} rows={questions.map((q) => ({
            key: q.id,
            cells: [q.body, q.category ?? '—', t.admin.levels[q.difficulty], <FontAwesomeIcon icon={q.active ? faCheck : faMinus} title={t.admin.active} />,
              <button className="btn-small" onClick={() => { setEditing(fromRow(q)); window.scrollTo(0, 0); }}><FontAwesomeIcon icon={faPen} />{t.admin.edit}</button>],
          }))} />
          <Pager page={page} setPage={setPage} count={questions.length} />
        </>
      )}</Loaded>
    </>
  );
}
