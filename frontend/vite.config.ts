import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
const shouldOpenBrowser = !process.env.CI && process.env.VITE_NO_OPEN !== '1'

export default defineConfig({
  plugins: [react()],
  server: {
    open: shouldOpenBrowser,
  },
  preview: {
    open: shouldOpenBrowser,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          mui: ['@mui/material', '@mui/icons-material', '@emotion/react', '@emotion/styled'],
          charts: ['apexcharts', 'react-apexcharts'],
          datagrid: ['@mui/x-data-grid', '@mui/x-date-pickers'],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
})

