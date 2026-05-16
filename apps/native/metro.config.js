const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");
const {
	wrapWithReanimatedMetroConfig,
} = require("react-native-reanimated/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Prevent Metro from watching sibling app directories that have files
// created/deleted rapidly (Vite dep-optimization temp dirs, Rust build
// incremental artifacts), which causes ENOENT crashes in FallbackWatcher.
config.resolver.blockList = [
	/apps[\\/]web[\\/]node_modules[\\/]\.vite[\\/].*/,
	/apps[\\/]mcp[\\/]target[\\/].*/,
];

module.exports = withUniwindConfig(wrapWithReanimatedMetroConfig(config), {
	cssEntryFile: "./global.css",
	dtsFile: "./uniwind-types.d.ts",
});
