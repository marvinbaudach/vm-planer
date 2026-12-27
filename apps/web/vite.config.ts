import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const DEV_PORT = 5173;
const DEFAULT_API_PORT = 8787;
// Several worktrees can run side by side, each with its own api port: API_PORT overrides the default.
const API_ORIGIN = `http://127.0.0.1:${process.env.API_PORT ?? String(DEFAULT_API_PORT)}`;
// three.js core alone minifies to about 750 kB (the vendor-three chunk was ~748 kB) and cannot be
// split further; it loads lazily with the scene, so the default 500 kB warning is raised just above
// it. Revisit this limit on three.js upgrades.
const CHUNK_SIZE_WARNING_KB = 900;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: DEV_PORT,
    strictPort: true,
    proxy: { "/api": API_ORIGIN },
  },
  build: {
    chunkSizeWarningLimit: CHUNK_SIZE_WARNING_KB,
    rolldownOptions: {
      // The wall configurator is a second page next to the 3D planner.
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        wall: fileURLToPath(new URL("wall.html", import.meta.url)),
      },
      output: {
        // React gets its own chunk, loaded with the entry; the scene stack (loaded lazily with StoreCanvas)
        // is cut into three.js core, the react-three helpers and the post-processing code.
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 40,
            },
            // zustand is shared by both pages; without its own chunk it lands in a 3D vendor chunk and
            // the wall page would preload the whole scene stack.
            {
              name: "vendor-zustand",
              test: /node_modules[\\/]zustand[\\/]/,
              priority: 50,
            },
            {
              name: "vendor-three",
              test: /node_modules[\\/]three[\\/]/,
              priority: 30,
            },
            {
              name: "vendor-postprocessing",
              test: /node_modules[\\/](postprocessing|@react-three[\\/]postprocessing)[\\/]/,
              priority: 20,
            },
            {
              name: "vendor-r3f",
              test: /node_modules[\\/](@react-three|three-stdlib)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
