import { defineConfig } from 'vite';
// Relative base: the built folder works from any address, including a sub-folder.
export default defineConfig({ base: './', server: { port: 5188, strictPort: true }, build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
