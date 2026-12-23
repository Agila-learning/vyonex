import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const packagesDir = path.resolve(__dirname, '../../packages');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@vyonex/api-client': path.join(packagesDir, 'api-client/src/index.ts'),
      '@vyonex/design-tokens': path.join(packagesDir, 'design-tokens/src/index.ts'),
      '@vyonex/shared-types': path.join(packagesDir, 'shared-types/src/index.ts'),
      '@vyonex/shared-utils': path.join(packagesDir, 'shared-utils/src/index.ts'),
      '@vyonex/validation': path.join(packagesDir, 'validation/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
