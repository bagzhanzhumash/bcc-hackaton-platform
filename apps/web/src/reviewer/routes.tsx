import { Route, Routes } from 'react-router-dom';
// Владелец: агент «Консоль проверяющего». Маршруты под /reviewer/*
export default function ReviewerRoutes() {
  return (
    <Routes>
      <Route index element={<div>Консоль проверяющего — в разработке</div>} />
    </Routes>
  );
}
