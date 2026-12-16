import { defineConfig } from 'vite';

// Relative base so the build works when uploaded to itch.io.
// index.html = current prototype (Seed of Ancient Light), bloomwave.html = earlier prototype.
export default defineConfig({
  base: './',
  build: { rolldownOptions: { input: { main: 'index.html', bloomwave: 'bloomwave.html' } } },
});
