import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api/v1/threats': 'http://127.0.0.1:8080',
        '/api/v1/news': 'http://127.0.0.1:8080',
        '/api/v1/auth': 'http://127.0.0.1:8081',
        '/api/v1/countries': 'http://127.0.0.1:8082',
        '/api/v1/analytics': 'http://127.0.0.1:8084',
        '/api/v1/analysis': 'http://127.0.0.1:8083',
      },
    },
  };
});
