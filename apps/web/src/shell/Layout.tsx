import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, HeaderDesktop, Typography } from 'bcc-design';
import { useRole } from './RoleContext';

// Каркас: шапка с переключателем роли. Владелец: агент «Каркас и дизайн».
export function Layout({ children }: { children: ReactNode }) {
  const { role, setRole } = useRole();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const switchTo = (r: 'partner' | 'reviewer') => { setRole(r); navigate(r === 'partner' ? '/partner' : '/reviewer'); };
  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <HeaderDesktop
        type="custom"
        leftContent={<Typography.Paragraph view="large">BCC Preflight</Typography.Paragraph>}
        userTitle={role === 'partner' ? 'Партнёр' : 'Проверяющий'}
        userSubtitle={pathname}
        actionButtons={[]}
      />
      <div style={{ display: 'flex', gap: 8, padding: 16 }}>
        <Button size="s" view={role === 'partner' ? 'accentPrimary' : 'accentSecondary'} onClick={() => switchTo('partner')}>Партнёр</Button>
        <Button size="s" view={role === 'reviewer' ? 'accentPrimary' : 'accentSecondary'} onClick={() => switchTo('reviewer')}>Проверяющий</Button>
      </div>
      <main style={{ flex: 1, padding: 24 }}>{children}</main>
    </div>
  );
}
