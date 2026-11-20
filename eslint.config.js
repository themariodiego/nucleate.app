import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    // Generated files, and the kit's own scripts and hooks, which this project does not maintain.
    ignores: [
      '**/dist',
      '**/migrations',
      '**/worker-configuration.d.ts',
      'scripts/board.mjs',
      '.claude',
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    // TypeScript already reports unknown names, in the type-checked scripts too.
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Tokens only (docs/DESIGN.md): a class name takes its value from a token, never from brackets.
    // A variant may have brackets, since it chooses when and not what: `aria-[busy=true]:`.
    files: ['apps/web/src/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...['Literal[value=', 'TemplateElement[value.raw='].map((text) => ({
          selector: `${text}/(^|[\\s:])-?[a-z][a-z0-9-]*-\\[[^\\]]*\\](?!:)/]`,
          message:
            'A class name with a value in brackets, such as `p-[13px]`, goes round the design tokens. Use a token of apps/web/src/styles.css, or add one there.',
        })),
      ],
    },
  },
  {
    // A spec takes `test` from e2e/support/, which gives it captions, pace and the last hold of a
    // recording. Playwright's own `test` has none of them, and nothing would fail.
    files: ['e2e/**'],
    ignores: ['e2e/support/evidence.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['test'],
              message:
                'Take `test` from e2e/support/evidence (or a `test` made from it with `extend`), so that a recording has its captions and its pace.',
            },
          ],
        },
      ],
    },
  },
);
