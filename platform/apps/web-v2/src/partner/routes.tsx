import { Navigate, Route, Routes } from 'react-router-dom';
import SubmissionsListPage from './SubmissionsListPage';
import WizardPage from './wizard/WizardPage';
import SubmissionPage from './submission/SubmissionPage';

// Владелец: агент «Портал партнёра v2». Маршруты под /partner/*
export default function PartnerRoutes() {
  return (
    <Routes>
      <Route index element={<SubmissionsListPage />} />
      <Route path="new" element={<WizardPage />} />
      <Route path="submissions/:id" element={<SubmissionPage />} />
      <Route path="*" element={<Navigate to="/partner" replace />} />
    </Routes>
  );
}
