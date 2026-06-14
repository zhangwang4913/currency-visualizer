import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// For GitHub Pages deployment, set base to '/<your-repo-name>/'
// e.g., base: '/currency-visualizer/'
export default defineConfig({
  plugins: [react()],
  base: '/currency-visualizer/',
  server: { port: 5174 },
});
