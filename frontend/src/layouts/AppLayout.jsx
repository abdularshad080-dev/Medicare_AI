import { Outlet } from 'react-router';
import { useAuth } from '../features/auth/AuthContext.jsx';

export default function AppLayout() {
  const { user, signOut } = useAuth();
  return (
    <>
      <header className="topbar">
        <strong>MediCare AI</strong>
        {user && <button type="button" className="link" onClick={signOut}>Log out</button>}
      </header>
      <main className="page">
        <Outlet />
      </main>
    </>
  );
}
