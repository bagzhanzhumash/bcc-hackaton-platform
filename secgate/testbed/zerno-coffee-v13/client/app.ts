import { loadRemoteConfig } from './api/http';

App({
  globalData: {
    config: null as null | Record<string, unknown>
  },

  async onLaunch() {
    // 1.3.0: конфиг — только данные (флаги, тексты); код из сети больше не исполняется
    this.globalData.config = await loadRemoteConfig();
  }
});