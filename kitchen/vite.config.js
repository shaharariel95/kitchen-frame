import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { fakeApi } from './dev/fake-api.js';

const src = (file) => fileURLToPath(new URL('./src/' + file, import.meta.url));
const personal = existsSync(src('personal.js')) ? src('personal.js') : src('personal.example.js');

// The wall tablet runs Android WebView 106: keep JS output within Chromium 106.
// CSS targets chrome61 on purpose: the tablet's WebView rejects 4/8-digit hex colours (#0000,
// #ffffffbf) even though Chrome 106 should support them, and a newer target lets the minifier
// rewrite transparent/rgba() into that form.
export default defineConfig({
  base: './',
  build: {
    target: 'chrome106',
    cssTarget: 'chrome61',
  },
  resolve: { alias: { '#personal': personal } },
  server: { host: true },
  plugins: [fakeApi()],
  test: {
    environment: 'node', // DOM tests opt in with `// @vitest-environment jsdom`
    include: ['test/**/*.test.js'],
    alias: { '#personal': src('personal.example.js') },
  },
});
