import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // Rapier ships its WebAssembly inlined, so one large vendor chunk is expected.
  build: { target: 'es2023', chunkSizeWarningLimit: 6000 },
});
