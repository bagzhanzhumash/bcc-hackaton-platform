import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Role } from '@preflight/shared';

const RoleContext = createContext<{ role: Role; setRole: (r: Role) => void }>({ role: 'partner', setRole: () => {} });

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>(() => {
    try { return (localStorage.getItem('preflight.role') as Role) || 'partner'; } catch { return 'partner'; }
  });
  const setRole = (r: Role) => { setRoleState(r); try { localStorage.setItem('preflight.role', r); } catch { /* ignore */ } };
  return <RoleContext.Provider value={{ role, setRole }}>{children}</RoleContext.Provider>;
}

export const useRole = () => useContext(RoleContext);
