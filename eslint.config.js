import js from "@eslint/js";
import astro from "eslint-plugin-astro";
import svelte from "eslint-plugin-svelte";
import globals from "globals";

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      ".astro/**",
      ".vercel/**",
      "public/**",
      "src/lib/icons.js",
    ],
  },
  js.configs.recommended,
  ...astro.configs["flat/recommended"],
  ...svelte.configs["flat/recommended"],
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    files: ["tests/**/*.js", "scripts/**/*.mjs", "*.config.*"],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ["**/*.astro", "**/*.svelte"],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "svelte/no-at-html-tags": "off",
      "svelte/prefer-svelte-reactivity": "off",
    },
  },
];
