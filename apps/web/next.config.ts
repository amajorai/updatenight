import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
