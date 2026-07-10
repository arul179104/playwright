// Standalone Vite server for the component gallery. Only needed when the app
// does not run on Vite (Next.js, webpack, etc.) — otherwise the gallery is
// served by the app's own dev server and this file is not used.
//
// Run with: npx vite --config playwright/vite.config.ts
// The gallery is served at the server root, so set `galleryUrl` in
// playwright/fixtures.ts to '/'.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';
// Uncomment the plugin for your framework:
// import react from '@vitejs/plugin-react';
// import vue from '@vitejs/plugin-vue';

export default defineConfig({
  root: fileURLToPath(new URL('./gallery', import.meta.url)),
  // plugins: [react()],
  server: { port: 3100 },
});
