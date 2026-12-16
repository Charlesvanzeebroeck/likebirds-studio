// @ts-check
import { defineConfig } from 'astro/config';
import studio from './integrations/studio.ts';

export default defineConfig({
  output: 'static',
  devToolbar: { enabled: false },
  server: { port: 4321 },
  integrations: [studio()],
  vite: {
    optimizeDeps: { exclude: ['wawoff2'] },
  },
});
