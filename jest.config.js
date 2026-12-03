/**
 * Tests automatiques : npm test
 * Les alias (@services, @utils…) viennent de babel.config.js.
 */
module.exports = {
  preset: 'jest-expo',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg)',
  ],
  // Ne parcourir que le code : le dossier contient aussi ios/, functions/ et une copie de node_modules
  roots: ['<rootDir>/src', '<rootDir>/api', '<rootDir>/tests'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.{ts,tsx}', '<rootDir>/tests/**/*.test.{ts,tsx}'],
  // Copie de node_modules créée par le Finder, Cloud Functions et projet iOS : hors des tests
  modulePathIgnorePatterns: ['<rootDir>/node_modules 2/', '<rootDir>/functions/', '<rootDir>/ios/'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', 'api/**/*.ts', '!**/*.d.ts', '!**/__tests__/**'],
};
