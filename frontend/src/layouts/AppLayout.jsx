import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { Icon } from '../components/ui/Icons.jsx';

const AppBadgesContext = createContext({
  pendingInvites: 0,
  unreadNotifications: 0,
  patients: [],
  refreshShell: () => {},
});
export const useAppShell = () => useContext(AppBadgesContext);

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'U';
}

export default function AppLayout() {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const [pendingInvites, setPendingInvites] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [patients, setPatients] = useState([]);

  const isAuthPage = ['/login', '/forgot-password', '/reset-password'].includes(pathname);

  const refreshShell = useCallback(async () => {
    if (!user) {
      setPendingInvites(0);
      setUnreadNotifications(0);
      setPatients([]);
      return;
    }
    const [notifs, pts, invs] = await Promise.all([
      api('/notifications').catch(() => ({ unreadCount: 0 })),
      api('/patients').catch(() => ({ patients: [] })),
      user.emailVerified ? api('/invitations').catch(() => ({ invitations: [] })) : Promise.resolve({ invitations: [] }),
    ]);
    setUnreadNotifications(notifs?.unreadCount ?? 0);
    setPatients(pts?.patients ?? []);
    setPendingInvites(invs?.invitations?.length ?? 0);
  }, [user]);

  useEffect(() => {
    refreshShell();
  }, [refreshShell, pathname]);

  if (!user && isAuthPage) {
    return <Outlet />;
  }
  if (!user) {
    return (
      <div className="content-narrow">
        <div className="mb-3">
          <Link to="/login" className="brand">
            <Icon.Logo size={26} />
            <span>MediCare AI</span>
          </Link>
        </div>
        <Outlet />
      </div>
    );
  }

  return (
    <AppBadgesContext.Provider value={{ pendingInvites, unreadNotifications, patients, refreshShell }}>
      <div className="shell">
        <aside className="sidebar">
          <Link to="/" className="brand">
            <Icon.Logo size={26} />
            <div>
              <span>MediCare AI</span>
              <span className="brand-sub">Family Care Workspace</span>
            </div>
          </Link>

          <nav className="nav-section" aria-label="Main">
            <span className="nav-section-label">Workspace</span>
            <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon.Home size={18} /> <span>Today</span>
            </NavLink>
            <NavLink to="/patients" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon.Users size={18} /> <span>People</span>
            </NavLink>
            <NavLink to="/notifications" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon.Bell size={18} /> <span>Alerts</span>
              {unreadNotifications > 0 && <span className="nav-pill">{unreadNotifications}</span>}
            </NavLink>
            <NavLink to="/invitations" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon.Mail size={18} /> <span>Invitations</span>
              {pendingInvites > 0 && <span className="nav-pill amber">{pendingInvites}</span>}
            </NavLink>
            <NavLink to="/status" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon.Activity size={18} /> <span>System status</span>
            </NavLink>
          </nav>

          {patients.length > 0 && (
            <nav className="nav-section" aria-label="Your people">
              <span className="nav-section-label">Quick Switch</span>
              {patients.slice(0, 6).map((p) => (
                <NavLink
                  key={p.id}
                  to={`/patients/${p.id}`}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <span className="avatar" style={{ width: 24, height: 24, fontSize: '0.7rem' }}>
                    {initials(p.fullName)}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.fullName}</span>
                </NavLink>
              ))}
            </nav>
          )}

          <div className="sidebar-footer">
            <div className="user-chip">
              <span className="avatar">{initials(user.fullName)}</span>
              <div className="user-meta">
                <div className="user-name">{user.fullName}</div>
                <div className="user-email">{user.email}</div>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={signOut}>
              <Icon.LogOut size={15} /> Log out
            </button>
          </div>
        </aside>

        <div className="shell-main">
          <header className="mobile-bar">
            <Link to="/" className="brand">
              <Icon.Logo size={24} />
              <span>MediCare AI</span>
            </Link>
            <button type="button" className="btn btn-ghost btn-sm" onClick={signOut} aria-label="Log out">
              <Icon.LogOut size={17} />
            </button>
          </header>

          <main className="content">
            <Outlet />
          </main>

          <nav className="mobile-nav" aria-label="Mobile navigation">
            <NavLink to="/" end className={({ isActive }) => isActive ? 'active' : ''}>
              <Icon.Home size={20} /><span>Today</span>
            </NavLink>
            <NavLink to="/patients" className={({ isActive }) => isActive ? 'active' : ''}>
              <Icon.Users size={20} /><span>People</span>
            </NavLink>
            <NavLink to="/notifications" className={({ isActive }) => isActive ? 'active' : ''}>
              <Icon.Bell size={20} /><span>Alerts</span>
              {unreadNotifications > 0 && <span className="mobile-dot" />}
            </NavLink>
            <NavLink to="/invitations" className={({ isActive }) => isActive ? 'active' : ''}>
              <Icon.Mail size={20} /><span>Invites</span>
              {pendingInvites > 0 && <span className="mobile-dot" />}
            </NavLink>
          </nav>
        </div>
      </div>
    </AppBadgesContext.Provider>
  );
}
