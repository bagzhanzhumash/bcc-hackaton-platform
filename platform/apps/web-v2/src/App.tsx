import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './shell/Layout';
import { RoleProvider } from './shell/RoleContext';
import { PageSkeleton } from './components/ui';

// Портал партнёра и консоль проверяющего грузятся отдельными чанками: роль в демо обычно одна.
const PartnerRoutes = lazy(() => import('./partner/routes'));
const ReviewerRoutes = lazy(() => import('./reviewer/routes'));

const page = (node: ReactNode, panels = 2) => <Suspense fallback={<PageSkeleton panels={panels} />}>{node}</Suspense>;

// Витрина общих компонентов (для разработки): только по прямой ссылке /dev/components, в навигации её нет.
const ComponentsShowcase = lazy(() => import('./dev/ComponentsShowcase'));

export function App() {
  return (
    <RoleProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/partner" replace />} />
          <Route path="/partner/*" element={page(<PartnerRoutes />)} />
          <Route path="/reviewer/*" element={page(<ReviewerRoutes />)} />
          <Route path="/dev/components" element={page(<ComponentsShowcase />, 3)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </RoleProvider>
  );
}
