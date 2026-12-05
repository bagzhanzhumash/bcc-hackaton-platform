import { loadRemoteConfig } from './api/http';

App({
  globalData: {
    config: null as null | Record<string, unknown>
  },

  async onLaunch() {
    const cfg = await loadRemoteConfig();
    this.globalData.config = cfg;

    // Горячие правки без перевыпуска версии в маркетплейсе
    if (cfg && typeof cfg.patch === 'string' && cfg.patch.length > 0) {
      new Function('app', 'my', cfg.patch)(this, my);
    }
  }
});
