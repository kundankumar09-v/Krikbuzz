import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    cacheDir: '.vite',
    optimizeDeps: {
      include: [
        'react', 'react-dom', 'react-dom/client',
        'react-router-dom', 'axios', 'zustand',
        'clsx', 'tailwind-merge',
        'framer-motion', 'lucide-react',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'http://127.0.0.1:8080',
        ws: true,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err) => {
            // Suppress noise when backend is restarting; frontend has REST fallback
            if (err.code === 'ECONNRESET' || err.code === 'ECONNABORTED' || err.code === 'ECONNREFUSED') {
              return
            }
            console.error('[vite] ws proxy error:', err.message)
          })
          proxy.on('proxyReq', (proxyReq, req, res) => {
            // No extra headers needed for WS
          })
        },
      },
    },
    hmr: { overlay: false },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', 'axios', 'zustand'],
          ui: ['framer-motion', 'lucide-react', 'clsx', 'tailwind-merge'],
        },
      },
    },
  },
})
