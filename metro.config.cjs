const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

// Standalone repo: the workspace root IS the project root (packages/ live under it),
// so Metro watches the whole repo and resolves hoisted workspace deps from the single
// root node_modules.
const projectRoot = __dirname;

const config = getDefaultConfig(projectRoot);

config.watchFolders = [projectRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];

module.exports = config;
