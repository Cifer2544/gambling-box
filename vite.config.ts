import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 使用相对路径，便于部署到 GitHub Pages 的项目子路径
  base: './',
  server: {
    host: true,
    port: 5173,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
