import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { FilePlus2, Inbox, Layers, LayoutList, Menu, RotateCcw, X, type LucideIcon } from 'lucide-react';
import { DEMO_PARTNER, type Role } from '@preflight/shared';
import { api, errorMessage } from '../api/client';
import { cn } from '../utils/cn';
import { Button, Callout, Modal, Segmented, Toaster } from '../components/ui';
import { useRole } from './RoleContext';

const ROLE_ROOT: Record<Role, string> = { partner: '/partner', reviewer: '/reviewer' };

/** Заголовок вкладки браузера по адресу: по нему ориентируются экранные дикторы и история браузера. */
function pageTitle(pathname: string): string {
  const id = pathname.match(/SUB-\d+/)?.[0];
  if (pathname.startsWith('/partner/new')) return 'Новая заявка';
  if (pathname.startsWith('/partner/submissions/') && id) return `Заявка ${id}`;
  if (pathname.startsWith('/partner')) return 'Мои заявки';
  if (pathname.startsWith('/reviewer/') && id) return `Заявка ${id} · проверка`;
  if (pathname.startsWith('/reviewer')) return 'Очередь проверки';
  if (pathname.startsWith('/dev')) return 'Витрина компонентов';
  return 'Портал';
}

interface NavItem {
  title: string;
  link: string;
  icon: LucideIcon;
  isActive: (pathname: string, search: string) => boolean;
}

const NAV: Record<Role, NavItem[]> = {
  partner: [
    { title: 'Мои заявки', link: '/partner', icon: LayoutList, isActive: (p) => p.startsWith('/partner') && !p.startsWith('/partner/new') },
    { title: 'Новая заявка', link: '/partner/new', icon: FilePlus2, isActive: (p) => p.startsWith('/partner/new') },
  ],
  reviewer: [
    { title: 'Очередь проверки', link: '/reviewer', icon: Inbox, isActive: (p, s) => p.startsWith('/reviewer') && !s.includes('tab=all') },
    { title: 'Все заявки', link: '/reviewer?tab=all', icon: Layers, isActive: (p, s) => p.startsWith('/reviewer') && s.includes('tab=all') },
  ],
};

const WORKSPACE: Record<Role, { title: string; caption: string }> = {
  partner: { title: 'Портал партнёра', caption: 'Публикация мини-приложений в суперапп' },
  reviewer: { title: 'Консоль проверяющего', caption: 'Решения по заявкам на основе проверок ИБ и QA' },
};

const USER: Record<Role, { title: string; subtitle: string; initials: string }> = {
  partner: { title: DEMO_PARTNER.replace(/^ТОО\s*/, '').replace(/[«»]/g, ''), subtitle: 'Партнёр', initials: 'CG' },
  reviewer: { title: 'Сотрудник ИБ/QA', subtitle: 'Проверяющий банка', initials: 'ПР' },
};

/** Знак продукта: «галочка-полоса» — пройденная предполётная проверка. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="9" fill="rgb(var(--c-board-3))" />
      <path d="M7.5 17l5 5L25 9.5" stroke="rgb(var(--c-beacon))" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.5 25.5h9" stroke="rgb(var(--c-board-ink))" strokeOpacity=".45" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SidebarContent({ role, onRole, onReset, onNavigate }: { role: Role; onRole: (r: Role) => void; onReset: () => void; onNavigate?: () => void }) {
  const { pathname, search } = useLocation();
  const isDev = pathname.startsWith('/dev');
  const user = USER[role];

  return (
    <div className="flex h-full flex-col">
      <Link to={ROLE_ROOT[role]} onClick={onNavigate} className="flex items-center gap-3 rounded-md px-2 py-1.5 focus-visible:outline-beacon">
        <BrandMark />
        <span className="min-w-0">
          <span className="block text-lg font-bold leading-5 tracking-[-0.01em] text-white">Preflight</span>
          <span className="block text-xs text-board-mute">для супераппа BCC</span>
        </span>
      </Link>

      <div className="mt-7 px-2">
        <p className="mb-2 text-xs font-medium text-board-mute">Роль в демо</p>
        <Segmented<Role>
          value={role}
          onValueChange={onRole}
          onBoard
          size="sm"
          className="flex w-full"
          aria-label="Роль в демо"
          data-pw="role-switch"
          options={[
            { value: 'partner', label: 'Партнёр', 'data-pw': 'role-partner' },
            { value: 'reviewer', label: 'Проверяющий', 'data-pw': 'role-reviewer' },
          ]}
        />
      </div>

      <nav aria-label="Основная навигация" className="mt-6 flex flex-col gap-0.5">
        {NAV[role].map((item) => {
          const active = !isDev && item.isActive(pathname, search);
          const Icon = item.icon;
          return (
            <Link
              key={item.link}
              to={item.link}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group relative flex h-10 items-center gap-3 rounded-md px-3 text-base font-medium transition-colors',
                active ? 'bg-white/[0.09] text-white' : 'text-board-mute hover:bg-white/[0.05] hover:text-board-ink',
              )}
            >
              <span aria-hidden className={cn('absolute left-0 top-2 h-6 w-[3px] rounded-r-full transition-colors', active ? 'bg-beacon' : 'bg-transparent')} />
              <Icon size={18} strokeWidth={1.9} className={active ? 'text-beacon' : 'text-board-mute group-hover:text-board-ink'} />
              {item.title}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3 pt-6">
        <div className="flex items-center gap-3 rounded-lg bg-white/[0.05] p-2.5 ring-1 ring-inset ring-white/[0.06]">
          <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-md text-sm font-bold', role === 'partner' ? 'bg-beacon text-board' : 'bg-cobalt text-white')}>
            {user.initials}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-board-ink">{user.title}</span>
            <span className="block text-xs text-board-mute">{user.subtitle}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onReset}
          data-pw="reset-demo"
          className="flex h-9 w-full items-center justify-center gap-2 rounded-md text-sm font-semibold text-board-mute ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.06] hover:text-board-ink"
        >
          <RotateCcw size={15} />
          Сбросить демо
        </button>
      </div>
    </div>
  );
}

/**
 * Каркас: тёмная боковая панель «борта» (знак, переключатель роли, навигация по роли, пользователь,
 * «Сбросить демо»), светлая рабочая область с липкой шапкой, контент ≤ 1280px. На узких экранах — выезжающее меню.
 */
export function Layout({ children }: { children: ReactNode }) {
  const { role, setRole } = useRole();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const firstRoute = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${pageTitle(pathname)} — BCC Preflight`;
    // После перехода фокус — на основное содержимое (WCAG: focus-on-route-change); при первой загрузке не трогаем.
    if (firstRoute.current) { firstRoute.current = false; return; }
    // Если новый экран уже сам поставил фокус (заголовок шага, окно), его не перебиваем.
    const main = document.getElementById('main');
    const active = document.activeElement;
    const placed = active && active !== document.body && (main?.contains(active) || active.closest('[role="dialog"]'));
    if (main && !placed) main.focus({ preventScroll: true });
  }, [pathname]);

  const switchTo = (r: Role) => {
    setMenuOpen(false);
    if (r === role && pathname === ROLE_ROOT[r]) return;
    setRole(r);
    navigate(ROLE_ROOT[r]);
  };

  const openReset = () => { setMenuOpen(false); setResetError(null); setResetOpen(true); };

  const doReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      await api.resetDemo();
      window.location.reload();
    } catch (e) {
      setResetting(false);
      setResetError(errorMessage(e, 'Сервер недоступен'));
    }
  };

  const ws = pathname.startsWith('/dev') ? { title: 'Витрина компонентов', caption: 'Разработка: общие компоненты v2 на демо-данных' } : WORKSPACE[role];

  return (
    <div className="min-h-screen lg:pl-[264px] print:pl-0">
      <a href="#main" className="sr-only z-[70] rounded bg-cobalt px-3 py-2 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Перейти к содержимому
      </a>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] bg-board px-4 py-5 lg:block print:hidden">
        <SidebarContent role={role} onRole={switchTo} onReset={openReset} />
      </aside>

      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[284px] max-w-[85vw] bg-board px-4 py-5 shadow-overlay animate-fade-in focus:outline-none lg:hidden">
            <Dialog.Title className="sr-only">Меню</Dialog.Title>
            <Dialog.Description className="sr-only">Навигация, роль в демо и сброс демо-данных</Dialog.Description>
            <Dialog.Close aria-label="Закрыть меню" className="absolute right-3 top-4 grid h-9 w-9 place-items-center rounded-md text-board-mute hover:bg-white/10 hover:text-white">
              <X size={18} />
            </Dialog.Close>
            <SidebarContent role={role} onRole={switchTo} onReset={openReset} onNavigate={() => setMenuOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <header className="sticky top-0 z-30 border-b border-line/80 bg-canvas/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-content items-center gap-3 px-4 sm:px-8">
          <button type="button" onClick={() => setMenuOpen(true)} aria-label="Открыть меню" className="-ml-1 grid h-10 w-10 place-items-center rounded-md text-ink hover:bg-ink/[0.06] lg:hidden">
            <Menu size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-md font-semibold leading-5">{ws.title}</p>
            <p className="truncate text-sm text-ink-3">{ws.caption}</p>
          </div>
          <span className="hidden items-center gap-2 rounded-sm border border-dashed border-line-strong px-2.5 py-1 text-xs font-medium text-ink-2 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-medium" />
            Демо-стенд, данные вымышленные
          </span>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-content px-4 pb-16 pt-8 focus:outline-none sm:px-8">
        {children}
      </main>

      <Modal
        open={resetOpen}
        onOpenChange={(o) => { if (!o) { setResetOpen(false); setResetError(null); } }}
        dismissible={!resetting}
        size="sm"
        icon={<span className="grid h-10 w-10 place-items-center rounded-md bg-medium-soft text-medium-ink"><RotateCcw size={20} /></span>}
        title="Сбросить демо-данные?"
        description="Все заявки, прогоны и решения вернутся к исходному демонстрационному набору. Страница перезагрузится."
        data-pw="reset-modal"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setResetOpen(false); setResetError(null); }} disabled={resetting}>Отмена</Button>
            <Button variant="danger" onClick={doReset} loading={resetting}>Сбросить</Button>
          </>
        }
      >
        {resetError ? (
          <Callout tone="danger" title="Не удалось сбросить демо">{resetError}</Callout>
        ) : (
          <p className="text-base text-ink-2">Используйте перед показом, чтобы начать сценарий с чистого листа.</p>
        )}
      </Modal>

      <Toaster />
    </div>
  );
}
