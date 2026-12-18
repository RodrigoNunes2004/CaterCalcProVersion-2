import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");

export default defineConfig({
  root: __dirname,
  // Resolve PostCSS/Tailwind from the application package root.
  envDir: root,
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
      "~": path.resolve(root, "src"),
      "@shared": path.resolve(root, "shared"),
    },
  },
  css: {
    postcss: path.resolve(root, "postcss.config.js"),
  },
  server: {
    strictPort: true,
    fs: {
      allow: [root],
    },
  },
});
