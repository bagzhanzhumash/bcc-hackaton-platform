import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import QueuePage from './QueuePage';
import SubmissionPage from './SubmissionPage';
import SlidePage from './SlidePage';
import ShowcasePage from './ShowcasePage';
import './reviewer.css';

function LegacyRedirect() {
  const { id } = useParams();
  return <Navigate to={`/reviewer/submissions/${id}`} replace />;
}

// Владелец: агент «Консоль проверяющего». Маршруты под /reviewer/*
export default function ReviewerRoutes() {
  return (
    <Routes>
      <Route index element={<QueuePage />} />
      <Route path="submissions/:id" element={<SubmissionPage />} />
      <Route path="submissions/:id/slide/:service" element={<SlidePage />} />
      <Route path="submissions/:id/showcase" element={<ShowcasePage />} />
      {/* Короткая ссылка /reviewer/SUB-1024 → карточка заявки */}
      <Route path=":id" element={<LegacyRedirect />} />
    </Routes>
  );
}
