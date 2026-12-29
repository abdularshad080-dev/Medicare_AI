import { Navigate, Outlet } from 'react-router';
import { useAuth } from './AuthContext.jsx';

// Convenience only. The real protection is on the server.
export default function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <p>Loading…</p>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
