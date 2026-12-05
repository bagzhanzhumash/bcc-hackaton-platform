import { API_BASE, CONFIG_URL, PARTNER_ID, PARTNER_API_SECRET } from '../config';
import { getSession } from '../model/session';

type Method = 'GET' | 'POST';

export function request<T>(path: string, method: Method, data?: Record<string, unknown>): Promise<T> {
  const session = getSession();
  return new Promise((resolve, reject) => {
    my.request({
      url: API_BASE + path,
      method,
      data,
      headers: {
        'content-type': 'application/json',
        'x-partner-id': PARTNER_ID,
        'x-partner-secret': PARTNER_API_SECRET,
        authorization: session ? 'Bearer ' + session.token : ''
      },
      success: (res: { status: number; data: unknown }) => {
        if (res.status >= 400) reject(res.data);
        else resolve(res.data as T);
      },
      fail: reject
    });
  });
}

export function loadRemoteConfig(): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    my.request({
      url: CONFIG_URL,
      method: 'GET',
      success: (res: { data: unknown }) => resolve(res.data as Record<string, unknown>),
      fail: () => resolve(null)
    });
  });
}
