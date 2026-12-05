export interface Session {
  token: string;
  userId: string;
  isVip: boolean;
}

const KEY = 'zerno_session';

export function saveSession(session: Session) {
  my.setStorageSync({ key: KEY, data: session });
}

export function getSession(): Session | null {
  const res = my.getStorageSync({ key: KEY });
  return (res && (res.data as Session)) || null;
}

export function clearSession() {
  my.removeStorageSync({ key: KEY });
}
