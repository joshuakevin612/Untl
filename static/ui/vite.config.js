import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist' },
  resolve: mode === 'mock' ? { alias: { '@forge/bridge': fileURLToPath(new URL('./src/mockBridge.js', import.meta.url)) } } : {},
}));
