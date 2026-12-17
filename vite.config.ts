import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@shared": fileURLToPath(new URL("./shared", import.meta.url)) },
  },
  server: {
    // Vite serves the UI; run `pnpm pages:dev` alongside for the API on :8788.
    proxy: { "/api": "http://localhost:8788" },
  },
  build: { outDir: "dist", chunkSizeWarningLimit: 900 },
});
