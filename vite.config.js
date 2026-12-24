import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const api = {
  target: 'http://127.0.0.1:3001',
  changeOrigin: false,
}

export default defineConfig({
  plugins: [react()],

  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,

    proxy: {
      '/api': { ...api },
      '/uploads': { ...api },
      '/images': { ...api },
    },

    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,zip}',
        '**/.git/**',
        '**/data/**',
        '**/.local/**',
        '**/server/**',
      ],
    },

    watch: {
      ignored: ['**/data/**', '**/.local/**'],
    },
  },
})
