import { defineConfig } from 'vite'
import { rss } from 'viteauto-plugin-rss'

export default defineConfig({
  plugins: [rss()],
})
