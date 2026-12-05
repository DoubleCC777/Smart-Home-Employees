import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import vuetify from 'vite-plugin-vuetify';
import { fileURLToPath, URL } from 'node:url';

// เว็บลูกบ้านเสิร์ฟที่ /resident/ จากเซิร์ฟเวอร์ Fastify ตัวเดิม
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: '/resident/',
    plugins: [vue(), vuetify({ autoImport: true })],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5174,
      host: true,
      proxy: { '/api': { target: env.VITE_PROXY_TARGET || 'http://localhost:3001', changeOrigin: true } },
    },
    build: {
      chunkSizeWarningLimit: 1200,
      rollupOptions: { output: { manualChunks: { three: ['three'], vuetify: ['vuetify'] } } },
    },
  };
});
