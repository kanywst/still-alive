import { defineConfig } from 'astro/config';

// The deploy workflow sets both from the repository it runs in, so forks need no edit here.
export default defineConfig({
  site: process.env.SITE_ORIGIN || undefined,
  base: process.env.SITE_BASE || '/',
  devToolbar: { enabled: false },
});
