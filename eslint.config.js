import { builtinModules } from "node:module";
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// packages/core and packages/wall are pure TypeScript. Bans are anchored regexes, so a relative
// path such as ./three/foo.ts never matches. Dynamic `import()` is covered by
// `no-restricted-syntax`, which `no-restricted-imports` does not see.
const message =
  "packages/core and packages/wall are pure TypeScript: no UI, 3D or Node imports.";
const bannedPackages = ["react", "react-dom", "three"];
const nodeBuiltins = builtinModules.filter(
  (name) => !name.startsWith("_") && !name.includes("/"),
);
const bannedSpecifier = `^(node:.*|@react-three/.*|(${[...bannedPackages, ...nodeBuiltins].join("|")})(/.*)?)$`;

export default tseslint.config(
  {
    ignores: [
      "**/node_modules",
      "**/.pnpm-store",
      "**/dist",
      "**/coverage",
      "pipeline/**",
      "apps/web/public/**",
      ".cache/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    files: ["packages/core/src/**/*.ts", "packages/wall/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [{ regex: bannedSpecifier, message }],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          // esquery ends a regex at the first `/`, so every slash is escaped.
          selector: `ImportExpression[source.value=/${bannedSpecifier.replaceAll("/", "\\/")}/]`,
          message,
        },
      ],
    },
  },
);
