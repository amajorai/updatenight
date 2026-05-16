import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	server: {
		port: 3001,
	},
	resolve: {
		tsconfigPaths: true,
	},
	optimizeDeps: {
		exclude: ["@updatenight/ai"],
	},
	plugins: [
		tailwindcss(),
		tanstackStart({
			router: {
				routesDirectory: "routes",
				generatedRouteTree: "routeTree.gen.ts",
			},
		}),
		viteReact(),
	],
});
