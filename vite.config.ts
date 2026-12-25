import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// base: './' 使用相对路径,保证 GitHub Pages 子路径(/zhoukan/)下可用
export default defineConfig({
  plugins: [vue()],
  base: './',
  // data/ 目录直接作为静态资源原样拷贝进 dist,前端按相对路径 fetch
  publicDir: 'data',
})
