import { Routes, Route } from 'react-router';
import AppLayout from './layouts/AppLayout.jsx';
import SystemStatus from './features/system/SystemStatus.jsx';
import AuthPage from './features/auth/AuthPage.jsx';
import RequireAuth from './features/auth/RequireAuth.jsx';
import PatientsPage from './features/patients/PatientsPage.jsx';
import PatientPage from './features/patients/PatientPage.jsx';
import InvitePage from './features/care-group/InvitePage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="login" element={<AuthPage />} />
        <Route path="status" element={<SystemStatus />} />
        <Route path="invite" element={<InvitePage />} />
        <Route element={<RequireAuth />}>
          <Route index element={<PatientsPage />} />
          <Route path="patients/:id" element={<PatientPage />} />
        </Route>
        <Route path="*" element={<p>Page not found.</p>} />
      </Route>
    </Routes>
  );
}
