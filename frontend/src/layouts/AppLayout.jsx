import { Outlet } from 'react-router';

export default function AppLayout() {
  return (
    <>
      <header className="topbar">
        <strong>MediCare AI</strong>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </>
  );
}
