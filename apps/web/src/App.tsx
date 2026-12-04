import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Layout } from './shell/Layout';
import { RoleProvider } from './shell/RoleContext';
import PartnerRoutes from './partner/routes';
import ReviewerRoutes from './reviewer/routes';

export function App() {
  return (
    <RoleProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/partner" replace />} />
          <Route path="/partner/*" element={<PartnerRoutes />} />
          <Route path="/reviewer/*" element={<ReviewerRoutes />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </RoleProvider>
  );
}
export { useLocation, useNavigate };
