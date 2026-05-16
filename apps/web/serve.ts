import { join } from "path";

const { default: handler } = await import("./dist/server/server.js");
const clientDir = join(import.meta.dir, "dist/client");
const port = Number(process.env.PORT ?? 3001);

Bun.serve({
	port,
	async fetch(req) {
		const { pathname } = new URL(req.url);
		const file = Bun.file(join(clientDir, pathname));
		if (await file.exists()) {
			return new Response(file);
		}
		return handler.fetch(req);
	},
});
