import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api': {
            target: 'http://localhost:8888',
            changeOrigin: true,
          },
        },
      },
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      // ── CONFIGURAÇÃO DE AUXÍLIO PARA MAIS DE 4000 QUESTÕES ──
      build: {
        chunkSizeWarningLimit: 2000, // Eleva o teto do aviso para 2MB para não poluir o terminal
        rollupOptions: {
          output: {
            // Divide o build final em pedaços inteligentes
            manualChunks(id) {
              // Isola todas as bibliotecas pesadas do node_modules (React, Lucide, etc) em um arquivo 'vendor'
              if (id.includes('node_modules')) {
                return 'vendor';
              }
              // Isola as questões estáticas de fallback/mock para que elas não travem o carregamento do código principal
              if (id.includes('constants') || id.includes('initialData')) {
                return 'questions-fallback-database';
              }
            }
          }
        }
      }
    };
});