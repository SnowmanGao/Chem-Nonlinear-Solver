import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function copyDirRecursive(src: string, dest: string) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (!fs.existsSync(destPath)) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function syncMathLiveAssetsPlugin() {
  return {
    name: 'sync-mathlive-assets',
    buildStart() {
      const mathliveRoot = path.resolve(__dirname, 'node_modules/mathlive');
      const publicTarget = path.resolve(__dirname, 'public/mathlive');
      copyDirRecursive(path.join(mathliveRoot, 'fonts'), path.join(publicTarget, 'fonts'));
      copyDirRecursive(path.join(mathliveRoot, 'sounds'), path.join(publicTarget, 'sounds'));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), syncMathLiveAssetsPlugin()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks: {
          mathlive: ['mathlive'],
          computeEngine: ['@cortex-js/compute-engine'],
          motion: ['motion/react'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    exclude: ['src/kernel/__tests__/**', 'node_modules/**'],
  },
});
