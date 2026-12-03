import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/organizer/',
  plugins: [react()],
  // Dietro il gateway arrivano richieste con il nome del server: vite preview le accetta tutte.
  preview: { allowedHosts: true },
});
