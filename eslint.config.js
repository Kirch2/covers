import js from "@eslint/js";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { project: "./tsconfig.json" },
      globals: {
        ...globals.node,
      },
    },
    plugins: { "@typescript-eslint": tsPlugin },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "off",         // TypeScript handles this via type checking
      "no-unused-vars": "off",   // superseded by @typescript-eslint/no-unused-vars
      "no-console": "warn",
      "no-constant-condition": ["error", { checkLoops: false }], // allow while(true) poll loops
    },
  },
  {
    // display.ts and errors.ts are the intentional console output layer
    files: ["src/utils/display.ts", "src/utils/errors.ts"],
    rules: {
      "no-console": "off",
    },
  },
];
