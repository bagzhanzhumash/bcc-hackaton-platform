import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import QueuePage from './QueuePage';
import SubmissionPage from './SubmissionPage';

/** Короткая ссылка /reviewer/SUB-1024 → карточка заявки. */
function LegacyRedirect() {
  const { id } = useParams();
  return <Navigate to={`/reviewer/submissions/${id}`} replace />;
}

// Владелец: агент «Консоль проверяющего v2». Маршруты под /reviewer/*
export default function ReviewerRoutes() {
  return (
    <Routes>
      <Route index element={<QueuePage />} />
      <Route path="submissions/:id" element={<SubmissionPage />} />
      <Route path=":id" element={<LegacyRedirect />} />
    </Routes>
  );
}
