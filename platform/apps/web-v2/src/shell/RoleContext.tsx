import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { Role } from '@preflight/shared';

const KEY = 'preflight.role';

function readRole(): Role {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'reviewer' || v === 'partner' ? v : 'partner';
  } catch {
    return 'partner';
  }
}

interface RoleState {
  role: Role;
  setRole: (r: Role) => void;
}

const RoleContext = createContext<RoleState>({ role: 'partner', setRole: () => {} });

/**
 * Роль в демо (партнёр / проверяющий). Хранится в localStorage (с try/catch),
 * следует за адресом: /reviewer/* включает «Проверяющий», /partner/* — «Партнёр».
 */
export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>(readRole);
  const { pathname } = useLocation();

  const setRole = useCallback((r: Role) => {
    setRoleState(r);
    try { localStorage.setItem(KEY, r); } catch { /* приватный режим — игнорируем */ }
  }, []);

  useEffect(() => {
    if (pathname.startsWith('/reviewer') && role !== 'reviewer') setRole('reviewer');
    else if (pathname.startsWith('/partner') && role !== 'partner') setRole('partner');
  }, [pathname, role, setRole]);

  const value = useMemo(() => ({ role, setRole }), [role, setRole]);
  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export const useRole = () => useContext(RoleContext);
