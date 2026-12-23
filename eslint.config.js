// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', 'coverage/*', 'node_modules/*'],
  },
  {
    // src/core is shared by Android and iOS forever: pure TypeScript only.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-native', 'react-native-*', 'expo', 'expo-*', '@expo/*'],
              message: 'src/core must stay free of React Native / Expo imports.',
            },
            {
              group: ['@/*', '@modules/*', '../features/*', '../app/*'],
              message: 'src/core must not depend on app code.',
            },
          ],
        },
      ],
    },
  },
]);
