import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// v2 использует те же доказательства (/evidence/*), что и v1, — берём public у apps/web.
export default defineConfig({
  plugins: [react()],
  publicDir: fileURLToPath(new URL('../web/public', import.meta.url)),
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: { '/api': 'http://localhost:8787' },
  },
  preview: { port: 5174 },
});
