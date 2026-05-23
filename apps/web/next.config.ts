import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	output: "standalone",
	outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
	transpilePackages: [
		"@updatenight/ui",
		"@updatenight/auth",
		"@updatenight/db",
		"@updatenight/email",
		"@updatenight/env",
		"@updatenight/analytics",
		"@updatenight/payments",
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
