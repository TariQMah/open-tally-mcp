import { quasar, transformAssetUrls } from "@quasar/vite-plugin";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls } }), quasar()],
  // The content security policy allows no data: addresses for fonts.
  build: { assetsInlineLimit: 0 },
  server: {
    host: "127.0.0.1",
    proxy: { "/api": "http://127.0.0.1:47800" },
  },
});
