import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(globalIgnores(['dist/']), js.configs.recommended, tseslint.configs.recommended, prettier, {
    rules: {
        '@typescript-eslint/array-type': ['error', { default: 'generic' }],
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        'consistent-return': 'warn',
        curly: 'error',
        'max-depth': ['error', 5],
        'max-params': ['error', 6],
        'no-constant-condition': ['error', { checkLoops: 'allExceptWhileTrue' }],
        'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
        'no-lonely-if': 'error',
        'no-nested-ternary': 'warn',
        'no-self-compare': 'error',
        'no-template-curly-in-string': 'error',
        'no-unreachable-loop': 'error',
        'no-useless-return': 'error',
    },
});
