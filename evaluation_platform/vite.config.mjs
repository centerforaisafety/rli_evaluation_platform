import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'url';

// Plugins
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { alphaTab } from '@coderline/alphatab/vite';


// https://vitejs.dev/config/
// Allow configuring the backend server URL through environment variable
// If VITE_BACKEND_URL is not set, use the PORT environment variable (defaults to 5001)
const port = process.env.PORT || 5001;
const backendUrl = process.env.VITE_BACKEND_URL || `http://localhost:${port}`;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    alphaTab()
  ],
  resolve: {
    alias: {
      '@server': fileURLToPath(new URL('./server', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    }
  },
  rollupOptions: {
    // Mark the Mozilla PDF viewer as external so Vite doesn't try to resolve its imports
    external: [fileURLToPath(
      new URL(
        'public/pdf/viewer.html',
        import.meta.url
      )
    )]
  },
  server: {
    proxy: {
      '/api': {
        target: backendUrl,
        changeOrigin: true,
      },
      '/public': {
        target: backendUrl,
        changeOrigin: true,
      },
      '/tasks': {
        target: backendUrl,
        changeOrigin: true,
      }
    },
    fs: {
      strict: false
    }
  }
})
