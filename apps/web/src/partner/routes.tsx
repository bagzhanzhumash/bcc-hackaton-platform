import { Route, Routes } from 'react-router-dom';
// Владелец: агент «Портал партнёра». Маршруты под /partner/*
export default function PartnerRoutes() {
  return (
    <Routes>
      <Route index element={<div>Портал партнёра — в разработке</div>} />
    </Routes>
  );
}
