import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider, Private, RequireAccount } from './auth';
import { BottomBar, Header, STAFF } from './nav';
import { t } from './i18n';
import { Home, Rules } from './pages/Home';
import { Forgot, Login, Register } from './pages/Account';
import { MockPay, Pay, PayReturn, RetryPay } from './pages/Pay';
import Quiz from './pages/Quiz';
import { History, Leaderboard, Winners } from './pages/Lists';
import { Profile } from './pages/Profile';
import Admin from './pages/admin/Admin';
import { applySeason, Garland, Snow, useSnow } from './season';
import './styles.css';

applySeason();

function Layout() {
  const [snow, toggleSnow] = useSnow();
  return (
    <div className="flex min-h-dvh flex-col pb-20 md:pb-0">
      <Header snow={snow} onSnow={toggleSnow} />
      <Garland />
      <Snow on={snow} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 has-[.admin]:max-w-5xl has-[.wide]:max-w-5xl has-[.quiz]:max-w-2xl">
        <RequireAccount>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/regleman" element={<Rules />} />
          <Route path="/koneksyon" element={<Login />} />
          <Route path="/enskripsyon" element={<Register />} />
          <Route path="/bliye-modpas" element={<Forgot />} />
          <Route path="/klasman" element={<Leaderboard />} />
          <Route path="/gayan" element={<Winners />} />
          <Route path="/peman" element={<Private><Pay /></Private>} />
          <Route path="/peman/retou" element={<Private><PayReturn /></Private>} />
          <Route path="/peman/mock" element={<Private><MockPay /></Private>} />
          <Route path="/peman/repase/:attemptId" element={<Private><RetryPay /></Private>} />
          <Route path="/tes" element={<Private><Quiz /></Private>} />
          <Route path="/istorik" element={<Private><History /></Private>} />
          <Route path="/pwofil" element={<Private><Profile /></Private>} />
          <Route path="/admin/*" element={<Private roles={STAFF}><Admin /></Private>} />
          <Route path="*" element={<Home />} />
        </Routes>
        </RequireAccount>
      </main>
      <footer className="py-5 text-center text-sm"><Link to="/regleman">{t.nav.rules}</Link></footer>
      <BottomBar />
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter><AuthProvider><Layout /></AuthProvider></BrowserRouter>
  </StrictMode>,
);
