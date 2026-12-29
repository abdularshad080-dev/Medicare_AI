import { Routes, Route } from 'react-router';
import AppLayout from './layouts/AppLayout.jsx';
import SystemStatus from './features/system/SystemStatus.jsx';
import AuthPage from './features/auth/AuthPage.jsx';
import RequireAuth from './features/auth/RequireAuth.jsx';
import DashboardPage from './features/dashboard/DashboardPage.jsx';
import PatientsPage from './features/patients/PatientsPage.jsx';
import PatientPage from './features/patients/PatientPage.jsx';
import EmergencyCardPage from './features/patients/EmergencyCardPage.jsx';
import ReminderActionPage from './features/doses/ReminderActionPage.jsx';
import NotificationsPage from './features/notifications/NotificationsPage.jsx';
import InvitationsPage from './features/care-group/InvitationsPage.jsx';
import InvitePage from './features/care-group/InvitePage.jsx';
import { VerifyEmailPage, ForgotPasswordPage, ResetPasswordPage } from './features/auth/EmailPages.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="login" element={<AuthPage />} />
        <Route path="status" element={<SystemStatus />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="invite" element={<InvitePage />} />
        <Route element={<RequireAuth />}>
          <Route index element={<DashboardPage />} />
          <Route path="patients" element={<PatientsPage />} />
          <Route path="patients/:id" element={<PatientPage />} />
          <Route path="patients/:id/emergency" element={<EmergencyCardPage />} />
          <Route path="reminder/:doseId" element={<ReminderActionPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="invitations" element={<InvitationsPage />} />
        </Route>
        <Route path="*" element={<p className="muted">Page not found.</p>} />
      </Route>
    </Routes>
  );
}
