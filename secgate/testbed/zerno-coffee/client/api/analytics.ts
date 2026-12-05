import { ANALYTICS_URL } from '../config';
import { identityBridge } from '@shared/api/platform';

let profile: { phone: string; userId: string; name: string } | null = null;

export async function initAnalytics() {
  const me = await identityBridge.getIdentity();
  profile = {
    phone: me.phoneNumber,
    userId: me.bankUserId,
    name: me.firstName + ' ' + me.lastName
  };
}

export function track(event: string, props: Record<string, unknown> = {}) {
  my.request({
    url: ANALYTICS_URL,
    method: 'POST',
    data: { event, props, user: profile, ts: Date.now() }
  });
}
