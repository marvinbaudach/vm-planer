import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { z } from "zod";

/** Packages whose resolved versions the bench shows; the ranges in package.json would not be the real ones. */
const REPORTED_PACKAGES = [
  "three",
  "@react-three/fiber",
  "@react-three/drei",
  "@react-three/postprocessing",
  "postprocessing",
  "three-gpu-pathtracer",
  "three-mesh-bvh",
  "react",
  "vite",
] as const;

const PackageJsonSchema = z.object({ version: z.string() });

function resolvedVersion(name: string): string {
  // Read the file directly: several packages do not export './package.json'. All reported packages are direct dependencies.
  const entry = fileURLToPath(
    new URL(`../node_modules/${name}/package.json`, import.meta.url),
  );
  return PackageJsonSchema.parse(JSON.parse(readFileSync(entry, "utf8")))
    .version;
}

const versions = Object.fromEntries(
  REPORTED_PACKAGES.map((name) => [name, resolvedVersion(name)]),
);

const html = (name: string): string =>
  fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  appType: "mpa",
  plugins: [react()],
  cacheDir: "../node_modules/.vite",
  define: { __PACKAGE_VERSIONS__: JSON.stringify(versions) },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: html("index.html"),
        preview: html("preview.html"),
        bench: html("bench.html"),
      },
    },
  },
});
