// Lint rules that keep files small and money safe. Architecture (who imports whom) is checked by scripts/check-architecture.mjs.
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/generated/**", "**/migrations/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 80, skipBlankLines: true, skipComments: true }],
      "no-restricted-globals": ["error", { name: "parseFloat", message: "Money is integer cents; never parse floats." }],
      "no-restricted-syntax": [
        "error",
        { selector: "ExportDefaultDeclaration", message: "Use named exports." },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Never inject HTML; render text (RT-003)." },
        { selector: "CallExpression[callee.object.name='sql'][callee.property.name='raw']", message: "No raw SQL strings; use Drizzle or the sql`` template (injection)." },
        { selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']", message: "Use node:crypto for anything random (SEC-012)." }
      ],
      // Security (specs/14 SDL-001): no dynamic code execution, no shelling out from app code.
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-imports": ["error", { paths: ["child_process", "node:child_process", "vm", "node:vm"].map((name) => ({ name, message: "No shell or dynamic code execution in app code." })) }],
      "@typescript-eslint/consistent-type-imports": "error"
    }
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "max-lines": ["error", { max: 500, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": "off",
      "no-restricted-syntax": ["error", { selector: "ExportDefaultDeclaration", message: "Use named exports." }]
    }
  },
  {
    // Next.js and Playwright load these files through default exports (DECISIONS-LOG 2026-12-20).
    files: [
      "apps/web/app/**/{page,layout,loading,error,not-found,global-error,template,default,route}.tsx", "apps/web/next.config.ts", "apps/web/postcss.config.mjs",
      "packages/testing/e2e/playwright.config.ts", "packages/testing/e2e/globalSetup.ts",
    ],
    rules: { "no-restricted-syntax": ["error", { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Never inject HTML; render text (RT-003)." }] }
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { URL: "readonly", console: "readonly", process: "readonly" } }
  },
  {
    files: ["packages/domain/**/*.ts"],
    rules: {
      "no-restricted-properties": ["error", { object: "Date", property: "now", message: "Domain takes time as an argument." }, { object: "Math", property: "random", message: "Domain is deterministic." }]
    }
  }
);
