import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Spinner } from 'bcc-design';
import { Layout } from './shell/Layout';
import { RoleProvider } from './shell/RoleContext';
import PartnerRoutes from './partner/routes';
import ReviewerRoutes from './reviewer/routes';
import './components/components.css';

// Временная витрина общих компонентов (для разработки): только по прямой ссылке /dev/components, в навигации её нет.
const ComponentsShowcase = lazy(() => import('./components/dev/ComponentsShowcase'));

export function App() {
  return (
    <RoleProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/partner" replace />} />
          <Route path="/partner/*" element={<PartnerRoutes />} />
          <Route path="/reviewer/*" element={<ReviewerRoutes />} />
          <Route
            path="/dev/components"
            element={
              <Suspense fallback={<Spinner size="md" visible />}>
                <ComponentsShowcase />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </RoleProvider>
  );
}
