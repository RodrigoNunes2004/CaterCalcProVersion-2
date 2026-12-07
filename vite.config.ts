import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "url";
import path from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
  // Production and Vercel preview builds both use mode=production for `vite build`.
  const useDevtoolsStub = mode === "production";

  return {
    plugins: [react()],
    resolve: {
      alias: [
        {
          // Defence in depth: @/ import must never resolve to the .dev module in production.
          find: "@/components/QueryDevtoolsGate",
          replacement: path.resolve(
            __dirname,
            useDevtoolsStub
              ? "src/components/QueryDevtoolsGate.stub.tsx"
              : "src/components/QueryDevtoolsGate.tsx"
          ),
        },
        { find: "@", replacement: path.resolve(__dirname, "./src") },
        { find: "~", replacement: path.resolve(__dirname, "./src") },
        { find: "@shared", replacement: path.resolve(__dirname, "./shared") },
      ],
    },
    build: {
      outDir: "dist/public",
    },
    server: {
      port: parseInt(process.env.VITE_DEV_PORT || "3000", 10),
      host: true,
      historyApiFallback: true,
      hmr: {
        port: parseInt(process.env.VITE_DEV_PORT || "3000", 10),
        host: process.env.VITE_DEV_HOST || "localhost",
      },
    },
  };
});
