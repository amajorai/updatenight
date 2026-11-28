import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	output: "standalone",
	outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
	// takumi's native rendering core must not be bundled, and its platform
	// .node binary has to be traced into the standalone output for the og routes.
	serverExternalPackages: ["@takumi-rs/image-response", "@takumi-rs/core"],
	outputFileTracingIncludes: {
		"/og/**": ["../../node_modules/.bun/@takumi-rs+core*/**"],
	},
	transpilePackages: [
		"@updatenight/ui",
		"@updatenight/env",
		"@updatenight/analytics",
		"@updatenight/icons",
	],
	images: {
		remotePatterns: [
			{
				protocol: "https",
				hostname: "**",
			},
		],
	},
};

export default nextConfig;
