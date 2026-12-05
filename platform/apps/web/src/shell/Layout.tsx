import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, HeaderDesktop, Logotype, ModalV2, Sidebar, SnackbarProvider } from 'bcc-design';
import type { NavigationItem } from 'bcc-design';
import { DEMO_PARTNER, type Role } from '@preflight/shared';
import { api } from '../api/client';
import { useRole } from './RoleContext';
import { ReviewerRail } from '../reviewer/ReviewerRail';
import { IconInbox, IconList, IconPlus, IconQueue, IconRefresh } from '../components/icons';
import './shell.css';

const ROLE_ROOT: Record<Role, string> = { partner: '/partner', reviewer: '/reviewer' };

const NAV: Record<Role, NavigationItem[]> = {
  partner: [
    { title: 'Мои заявки', link: '/partner', icon: <IconList /> },
    { title: 'Новая заявка', link: '/partner/new', icon: <IconPlus /> },
  ],
  reviewer: [
    { title: 'Очередь проверки', link: '/reviewer', icon: <IconQueue /> },
    { title: 'Все заявки', link: '/reviewer?tab=all', icon: <IconInbox /> },
  ],
};

const USER: Record<Role, { title: string; subtitle: string; initials: string }> = {
  // userSubtitle рисуется сверху серым, userTitle — ниже жирным; ширина текста ~136px.
  partner: { title: DEMO_PARTNER.replace(/^ТОО\s*/, '').replace(/[«»]/g, ''), subtitle: 'Партнёр', initials: 'CG' },
  reviewer: { title: 'Сотрудник ИБ/QA', subtitle: 'Проверяющий', initials: 'ПР' },
};

/** Сегментный переключатель роли в шапке. */
function RoleSwitch({ role, onChange }: { role: Role; onChange: (r: Role) => void }) {
  const items: { id: Role; label: string }[] = [
    { id: 'partner', label: 'Партнёр' },
    { id: 'reviewer', label: 'Проверяющий' },
  ];
  return (
    <div className="pf-role-switch" role="radiogroup" aria-label="Роль в демо" data-pw="role-switch">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="radio"
          aria-checked={role === it.id}
          className={`pf-role-switch__btn ${role === it.id ? 'pf-role-switch__btn--active' : ''}`}
          onClick={() => onChange(it.id)}
          data-pw={`role-${it.id}`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Каркас десктоп-портала: боковая навигация по роли, шапка с переключателем роли и сбросом демо, контент ≤ 1280px. */
export function Layout({ children }: { children: ReactNode }) {
  const { role, setRole } = useRole();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Роль следует за адресом: прямой переход на /reviewer/... включает роль «Проверяющий».
  useEffect(() => {
    if (pathname.startsWith('/reviewer') && role !== 'reviewer') setRole('reviewer');
    else if (pathname.startsWith('/partner') && role !== 'partner') setRole('partner');
  }, [pathname, role, setRole]);

  const switchTo = (r: Role) => {
    if (r === role && pathname === ROLE_ROOT[r]) return;
    setRole(r);
    navigate(ROLE_ROOT[r]);
  };

  const doReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      await api.resetDemo();
      window.location.reload();
    } catch (e) {
      setResetting(false);
      setResetError(e instanceof Error ? e.message : 'Сервер недоступен');
    }
  };

  const isDev = pathname.startsWith('/dev');
  const activeLink = pathname + search;
  const nav = useMemo(() => NAV[role], [role]);
  const user = USER[role];

  // Слайд для презентации — полноэкранный, без каркаса.
  if (/\/(slide\/|showcase$)/.test(pathname)) return <>{children}</>;

  return (
    <SnackbarProvider>
      <div className="pf-shell">
        {role === 'reviewer' && !isDev ? (
          <ReviewerRail />
        ) : (
          <Sidebar
            className="pf-shell__sidebar"
            type="admin"
            navigationList={nav}
            activeLink={isDev ? '' : activeLink}
            handleNavigate={(link) => navigate(link)}
            customHeaderLogo={
              <div className="pf-brand">
                <Logotype.Bcc size="sm" />
                <span className="pf-brand__product">Preflight</span>
              </div>
            }
          />
        )}

        <div className="pf-shell__main">
          <HeaderDesktop
            className="pf-shell__header"
            type="custom"
            leftContent={
              <div className="pf-header-left">
                <div className="pf-header-left__title">
                  <span className="pf-header-left__name">BCC Preflight</span>
                  <span className="pf-header-left__caption">
                    {role === 'partner' ? 'Портал партнёра · публикация мини-приложений' : 'Консоль проверяющего · ИБ и QA'}
                  </span>
                </div>
                <div className="pf-header-left__controls">
                  <span className="pf-header-left__label">Роль в демо</span>
                  <RoleSwitch role={role} onChange={switchTo} />
                  <Button size="s" view="neutralFilledSecondary" iconLeft={<IconRefresh size={16} />} onClick={() => setResetOpen(true)} data-pw="reset-demo">
                    Сбросить демо
                  </Button>
                </div>
              </div>
            }
            userTitle={user.title}
            userSubtitle={user.subtitle}
            userAvatar={<span className={`pf-avatar pf-avatar--${role}`}>{user.initials}</span>}
          />

          <main className="pf-shell__content">
            <div className="pf-container">{children}</div>
          </main>
        </div>
      </div>

      <ModalV2
        open={resetOpen}
        onClose={() => { if (!resetting) { setResetOpen(false); setResetError(null); } }}
        type="custom"
        status="warning"
        title="Сбросить демо-данные?"
        description="Все заявки, прогоны и решения вернутся к исходному демонстрационному набору. Страница перезагрузится."
        width={480}
        actions={[
          { view: 'accentSecondary', title: 'Отмена', onClick: () => { setResetOpen(false); setResetError(null); }, disabled: resetting },
          { view: 'accentPrimary', title: 'Сбросить', onClick: doReset, loading: resetting },
        ]}
        actionsPosition="right"
      >
        {resetError && (
          <Alert autoCloseDelay={null} variant="error" title="Не удалось сбросить демо" fullWidth>
            {resetError}. Проверьте, что API запущен (npm run dev).
          </Alert>
        )}
      </ModalV2>
    </SnackbarProvider>
  );
}
