import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBook, faCircleQuestion, faMoneyBillWave, faStopwatch, faTags, faTrophy, faUsers } from '@fortawesome/free-solid-svg-icons';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../../auth';
import { t } from '../../i18n';
import Questions from './Questions';
import Subjects from './Subjects';
import { Attempts, Audit, Payments, Users, Winners } from './Records';

export default function Admin() {
  const { user } = useAuth();
  const tabs = [
    ['kesyon', t.admin.questions, <Questions />, faCircleQuestion],
    ...(user.role === 'admin' ? [
      ['matye', t.admin.subjects, <Subjects />, faTags],
      ['jwe', t.admin.users, <Users />, faUsers],
      ['peman', t.admin.payments, <Payments />, faMoneyBillWave],
      ['tes', t.admin.attempts, <Attempts />, faStopwatch],
      ['gayan', t.admin.winners, <Winners />, faTrophy],
      ['jounal', t.admin.audit, <Audit />, faBook],
    ] : []),
  ];
  return (
    <section className="admin">
      <nav className="tabs -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1">
        {tabs.map(([path, label, , icon]) => (
          <NavLink key={path} to={`/admin/${path}`}
            className={({ isActive }) => `shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${isActive ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white text-navy'}`}><FontAwesomeIcon icon={icon} className="mr-1.5" />{label}</NavLink>
        ))}
      </nav>
      <Routes>
        {tabs.map(([path, , element]) => <Route key={path} path={path} element={element} />)}
        <Route path="*" element={<Navigate to="/admin/kesyon" replace />} />
      </Routes>
    </section>
  );
}
