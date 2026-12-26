import { Routes, Route } from 'react-router';
import AppLayout from './layouts/AppLayout.jsx';
import SystemStatus from './features/system/SystemStatus.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<SystemStatus />} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Route>
    </Routes>
  );
}
