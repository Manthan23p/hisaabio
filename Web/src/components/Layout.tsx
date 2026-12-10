import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { HandCoins, History, LayoutDashboard, Moon, Plus, RefreshCw, Settings, Sun, Users } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTheme } from '../hooks/useTheme';
import { useOnline } from '../hooks/usePWA';
import { useToast } from './feedback';
import { Button } from './ui';
import { isNativeApp } from '../lib/platform';
import { COPYRIGHT } from '../lib/about';

const NAV = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/expenses', label: 'History', icon: History },
  { to: '/settlements', label: 'Settle Up', icon: HandCoins },
  { to: '/users', label: 'People', icon: Users },
];

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Hisaabio home">
      <img src="logo.svg" alt="" width={34} height={34} />
      <span>
        Hisaabio
        <small>Share costs. Stay fair.</small>
      </span>
    </Link>
  );
}

function ThemeButton() {
  const { isDark, toggle } = useTheme();
  return (
    <button type="button" className="icon-btn theme-toggle" onClick={toggle} aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} title="Toggle theme">
      {isDark ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}

function UpdateBanner() {
  const toast = useToast();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onOfflineReady() {
      toast.success('Hisaabio now works without internet.');
    },
    onRegisterError(e) {
      console.warn('Service worker registration failed', e);
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status">
      <RefreshCw size={18} />
      A new version is ready.
      <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
        Later
      </Button>
      <Button size="sm" variant="primary" onClick={() => updateServiceWorker(true)}>
        Update
      </Button>
    </div>
  );
}

export function Layout() {
  const location = useLocation();
  const online = useOnline();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <div className="bg-fx" aria-hidden>
        <div className="grid" />
      </div>

      <aside className="sidebar" aria-label="Main navigation">
        <Brand />
        <Link to="/add" className="btn btn-primary btn-lg side-cta">
          <Plus size={20} className="spin-hover" /> Add expense
        </Link>
        <nav className="side-nav">
          <div className="side-label">Menu</div>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `side-item ${isActive ? 'active' : ''}`}>
              <Icon size={20} />
              {label}
            </NavLink>
          ))}
          <div className="side-label">App</div>
          <NavLink to="/settings" className={({ isActive }) => `side-item ${isActive ? 'active' : ''}`}>
            <Settings size={20} />
            Settings &amp; Backup
          </NavLink>
        </nav>
        <div className="sidebar-foot">
          <div className="row between">
            <span className={`status-chip ${online ? '' : 'off'}`} title="All data is stored on this device">
              <span className="dot" />
              {online ? 'Saved on this device' : 'No internet · still saved'}
            </span>
            <ThemeButton />
          </div>
          <div className="copyright">{COPYRIGHT}</div>
        </div>
      </aside>

      <header className="topbar">
        <Brand />
        <ThemeButton />
        <NavLink to="/settings" className="icon-btn" aria-label="Settings and backup">
          <Settings size={20} />
        </NavLink>
      </header>

      <main className="main" id="main">
        <div className="main-inner">
          <div key={location.pathname}>
            <Outlet />
          </div>
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV.slice(0, 2).map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `bn-item ${isActive ? 'active' : ''}`}>
            <Icon size={22} />
            {label}
          </NavLink>
        ))}
        <NavLink to="/add" className={({ isActive }) => `bn-add ${isActive ? 'active' : ''}`} aria-label="Add expense">
          <Plus size={28} strokeWidth={2.5} />
        </NavLink>
        {NAV.slice(2).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `bn-item ${isActive ? 'active' : ''}`}>
            <Icon size={22} />
            {label}
          </NavLink>
        ))}
      </nav>

      {!isNativeApp() && <UpdateBanner />}
    </div>
  );
}
