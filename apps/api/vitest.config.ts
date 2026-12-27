import { defineConfig } from "vitest/config";

/** The files that run a real model: heavy on CPU and memory, so nothing else runs beside them. */
const REAL_MODEL_TESTS = [
  "test/depth-model.test.ts",
  "test/depth-shops.test.ts",
  "test/segment-model.test.ts",
];

export default defineConfig({
  test: {
    environment: "node",
    // The render and photo tests do real image work; under load they exceed the 5 s default.
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["test/**/*.test.ts"],
          exclude: REAL_MODEL_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: "real-model",
          include: REAL_MODEL_TESTS,
          // Group 1 starts only after the unit project (group 0) has finished.
          sequence: { groupOrder: 1 },
          fileParallelism: false,
        },
      },
    ],
  },
});
