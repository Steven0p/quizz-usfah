import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRightFromBracket, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { api, session } from '../api';
import { useAuth } from '../auth';
import { useAction } from '../hooks';
import { t } from '../i18n';
import { Alert, Check, Field } from '../ui';

export function Profile() {
  const { user, setUser } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();

  // Rechaje nèt: pa gen done kont lan ki rete nan memwa
  const leave = () => { session.clear(); window.location.assign('/'); };
  return (
    <section className="card">
      <h1>{t.profile.title}</h1>
      <p><b>{user.name}</b><br />{user.phone}<br />{user.email}</p>
      {user.role === 'player' && (
        <Check checked={user.publishConsent} disabled={busy} onChange={(e) => {
          const publishConsent = e.target.checked;
          setUser({ ...user, publishConsent }); // koche touswit, defè si sèvè a refize
          run(async () => {
            try { await api.patch('/me', { publishConsent }); } catch (err) { setUser(user); throw err; }
          });
        }}>{t.profile.consent}</Check>
      )}
      <Alert error={error} />
      <button className="btn-secondary" onClick={() => run(async () => { await api.post('/auth/logout'); leave(); })}><FontAwesomeIcon icon={faRightFromBracket} />{t.profile.logout}</button>
      {!deleting
        ? <button className="btn-link text-red-700!" onClick={() => setDeleting(true)}><FontAwesomeIcon icon={faTrash} className="mr-1.5" />{t.profile.delete}</button>
        : (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api.del('/me', { password }); leave(); }); }}>
            <Alert kind="error">{t.profile.deleteWarn}</Alert>
            <Field label={t.common.password} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="btn-danger" disabled={busy}><FontAwesomeIcon icon={faTrash} />{t.profile.deleteConfirm}</button>
            <button type="button" className="btn-secondary" onClick={() => setDeleting(false)}><FontAwesomeIcon icon={faXmark} />{t.common.cancel}</button>
          </form>
        )}
    </section>
  );
}
