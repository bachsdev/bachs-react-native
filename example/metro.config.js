const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sdkRoot = path.resolve(projectRoot, '..');
const escape = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [sdkRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
];
config.resolver.blockList = [
  new RegExp(`^${escape(path.resolve(sdkRoot, 'node_modules'))}/.*`),
];
config.resolver.extraNodeModules = {
  '@bachs/react-native': path.resolve(sdkRoot, 'src'),
  react: path.resolve(projectRoot, 'node_modules/react'),
  'react-native': path.resolve(projectRoot, 'node_modules/react-native'),
  'react-native-webview': path.resolve(projectRoot, 'node_modules/react-native-webview'),
};

module.exports = config;
