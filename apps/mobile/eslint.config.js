const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

// Style properties that carry a length. Anything measured on the 520px Figma artboard must be
// projected onto the device before it reaches one of these — see src/theme/scaleTheme.ts.
const LENGTH_PROPS = [
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'padding',
  'paddingTop',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'paddingHorizontal',
  'paddingVertical',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
  'gap',
  'rowGap',
  'columnGap',
  'flexBasis',
  'borderRadius',
  'borderWidth',
  'top',
  'bottom',
  'left',
  'right',
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'strokeWidth',
].join('|');

const IN_STYLESHEET =
  "CallExpression[callee.object.name='StyleSheet'][callee.property.name='create'] " +
  `Property[key.name=/^(${LENGTH_PROPS})$/]`;

const STYLESHEET_MESSAGE =
  'Artboard lengths must reach the style tree through the scaled theme or s(). ' +
  'StyleSheet.create runs at module scope, which cannot see the device width, so a literal here ' +
  'renders at its raw 520px artboard value. Move it into the component body.';

const RAW_TOKEN_MESSAGE =
  'Read tokens off useTheme(), not the module exports. The exports are unscaled 520px artboard ' +
  'space; useTheme() returns them projected onto this device. `import type` is fine.';

/** Raw token modules and the value names that must not be imported from them outside the theme. */
const rawTokenSelectors = ['@/theme', '@/theme/tokens', '@/theme/typography'].map((source) => ({
  selector:
    `ImportDeclaration[importKind!='type'][source.value='${source}'] > ` +
    "ImportSpecifier[importKind!='type']" +
    '[imported.name=/^(spacing|radii|sizes|shadows|shadowSpecs|typography)$/]',
  message: RAW_TOKEN_MESSAGE,
}));

// The app vibrates only on the bottom bar (owner, 2026-11-08, §191): nothing else may import the
// haptics helper. `src/navigation` (the tab bar and the centre button) and the dev screens are
// exempt below.
const HAPTICS_ONLY_IN_NAV = {
  name: '@/lib',
  importNames: ['haptics'],
  message: 'Only the bottom bar vibrates (§191). Do not add haptics here.',
};
const MOCK_IMPORTS = {
  group: ['@/data/mock/*', '**/data/mock/*', '@nextkin/shared/mock', '@nextkin/shared/mock/*'],
  message: 'Import data through @/data/queries hooks, not mock fixtures.',
};

const MAIL_FENCE_MESSAGE =
  'Gmail data never leaves the phone (§275): the mail module may not import the API, repos, ' +
  'events or the crash reporter.';
const MAIL_FENCE = [
  { group: ['@/data/queries', '@/data/queries/*'], message: MAIL_FENCE_MESSAGE },
  {
    group: [
      '@/data/repos',
      '@/data/repos/*',
      '@/data/clerkSession',
      '@/data/uploader',
      '@/data/pushDevice',
      '@/lib/crashReports',
      '@nextkin/shared/queries',
      '@nextkin/shared/queries/*',
      '@nextkin/shared/repos',
      '@nextkin/shared/repos/*',
      '@nextkin/shared/auth',
      '@nextkin/shared/auth/*',
      '@sentry/*',
    ],
    message: MAIL_FENCE_MESSAGE,
  },
];

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    ignores: ['dist/*', '.expo/*', 'node_modules/*', 'coverage/*'],
  },
  {
    rules: {
      'import/no-unresolved': 'off',
      // Screens must consume data through query hooks, never fixtures directly.
      'no-restricted-imports': [
        'error',
        {
          paths: [HAPTICS_ONLY_IN_NAV],
          patterns: [
            {
              group: [
                '@/data/mock/*',
                '**/data/mock/*',
                '@nextkin/shared/mock',
                '@nextkin/shared/mock/*',
              ],
              message: 'Import data through @/data/queries hooks, not mock fixtures.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'warn',
        // `raw` starting with a digit picks out numeric literals, so percentage strings like
        // '100%' — which are already device-relative — do not trip the rule.
        {
          selector: `${IN_STYLESHEET} > Literal[raw=/^[0-9]/][value!=0]`,
          message: STYLESHEET_MESSAGE,
        },
        {
          selector: `${IN_STYLESHEET} > UnaryExpression[operator='-']`,
          message: STYLESHEET_MESSAGE,
        },
        ...rawTokenSelectors,
      ],
    },
  },
  {
    // The theme builds the scaled values, the dev oracle deliberately lays out at 520, and the
    // dev gallery and tests read raw artboard tokens on purpose.
    files: ['src/theme/**', 'src/dev/**', 'app/dev/**', '**/__tests__/**', '**/*.test.*'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: ['src/data/**', '**/__tests__/**', '**/*.test.*', 'app/dev/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/navigation/**', 'src/ui/dev/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [MOCK_IMPORTS] }] },
  },
  {
    // Gmail on the phone (§275): mail, tokens and anything derived from them stay on the device.
    // The mail module may not reach NextKin's API, the crash reporter or the mock data; a status
    // change goes out only through the screen's own status call. Its settings screen may read who
    // is signed in.
    files: ['src/features/mail/**'],
    ignores: ['src/features/mail/screens/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [HAPTICS_ONLY_IN_NAV],
          patterns: [MOCK_IMPORTS, ...MAIL_FENCE],
        },
      ],
    },
  },
  {
    files: ['src/features/mail/screens/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [HAPTICS_ONLY_IN_NAV],
          patterns: [MOCK_IMPORTS, ...MAIL_FENCE.slice(1)],
        },
      ],
    },
  },
  {
    // Plain Node tooling: the TypeScript parser's scope never reaches these .js/.cjs files.
    files: ['scripts/**/*.cjs', '__tests__/**/*.js'],
    languageOptions: { globals: { __dirname: 'readonly', Buffer: 'readonly' } },
  },
  {
    files: ['__tests__/**/*.js'],
    languageOptions: {
      globals: { describe: 'readonly', it: 'readonly', expect: 'readonly' },
    },
  },
]);
