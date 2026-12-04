import { Navigate, Route, Routes } from 'react-router-dom';
import SubmissionsListPage from './SubmissionsListPage';
import WizardPage from './wizard/WizardPage';
import SubmissionPage from './submission/SubmissionPage';
import './partner.css';

// Владелец: агент «Портал партнёра». Маршруты под /partner/*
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
