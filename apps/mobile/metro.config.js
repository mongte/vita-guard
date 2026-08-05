// Monorepo-friendly Metro config (pnpm workspace root above apps/mobile)
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Keep Expo defaults (projectRoot) and add monorepo workspace root
config.watchFolders = Array.from(
  new Set([...(config.watchFolders ?? []), projectRoot, workspaceRoot]),
);
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
// Avoid walking into broken optional packages
config.resolver.blockList = [
  /.*\/node_modules\/expo-text-extractor\/.*/,
  /.*\/node_modules\/@sentry\/react-native\/.*/,
];

module.exports = config;
