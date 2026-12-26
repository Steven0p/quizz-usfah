import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBan, faCheck, faPen, faPlus, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { api } from '../../api';
import { useAction, useLoad } from '../../hooks';
import { t } from '../../i18n';
import { Alert, Field, Table } from '../../ui';

const Btn = ({ children, ...props }) => <button className="btn-small" {...props}>{children}</button>;

export default function Subjects() {
  const state = useLoad(() => api.get('/admin/subjects').then((r) => r.subjects));
  const { busy, error, run } = useAction();
  const [draft, setDraft] = useState('');
  const [renaming, setRenaming] = useState(null); // { name, value }

  const reload = () => { state.reload(); setRenaming(null); };
  const act = (fn) => run(fn).then(reload);

  const create = (e) => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    act(() => api.post('/admin/subjects', { name })).then(() => setDraft(''));
  };
  const rename = (e) => {
    e.preventDefault();
    const name = renaming.value.trim();
    if (!name || name === renaming.name) return setRenaming(null);
    act(() => api.patch(`/admin/subjects/${encodeURIComponent(renaming.name)}`, { name }));
  };
  const toggle = (s) => act(() => api.patch(`/admin/subjects/${encodeURIComponent(s.name)}`, { active: !s.active }));
  const remove = (s) => {
    if (!window.confirm(t.admin.subjectDeleteSure(s.name))) return;
    act(() => api.del(`/admin/subjects/${encodeURIComponent(s.name)}`));
  };

  return (
    <>
      <form className="card mb-4 flex flex-wrap items-end gap-3" onSubmit={create}>
        <Field label={t.admin.subjectName} required maxLength={60} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn-primary" disabled={busy}><FontAwesomeIcon icon={faPlus} />{t.admin.subjectAdd}</button>
      </form>
      <Alert error={error} />
      {state.error && <Alert error={state.error} />}
      {state.data && (
        <Table head={[t.admin.subjectName, t.admin.active, '']} rows={state.data.map((s) => ({
          key: s.name,
          cells: [
            renaming?.name === s.name
              ? (
                <form className="flex items-center gap-2" onSubmit={rename}>
                  <Field label="" maxLength={60} value={renaming.value} onChange={(e) => setRenaming({ ...renaming, value: e.target.value })} />
                  <Btn disabled={busy}><FontAwesomeIcon icon={faCheck} /></Btn>
                  <Btn type="button" disabled={busy} onClick={() => setRenaming(null)}><FontAwesomeIcon icon={faXmark} /></Btn>
                </form>
              )
              : s.name,
            <FontAwesomeIcon icon={s.active ? faCheck : faXmark} className={s.active ? 'text-green-700' : 'text-slate-400'} title={t.admin.active} />,
            renaming?.name !== s.name && <>
              <Btn disabled={busy} onClick={() => setRenaming({ name: s.name, value: s.name })}><FontAwesomeIcon icon={faPen} />{t.admin.edit}</Btn>
              <Btn disabled={busy} onClick={() => toggle(s)}><FontAwesomeIcon icon={s.active ? faBan : faCheck} />{s.active ? t.admin.block : t.admin.unblock}</Btn>
              <Btn disabled={busy} onClick={() => remove(s)}><FontAwesomeIcon icon={faTrash} />{t.common.delete}</Btn>
            </>,
          ],
        }))} />
      )}
    </>
  );
}
