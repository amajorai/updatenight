// The two own servers of feature-domain-rating.scenes.mjs. The score is only
// asked for when SITE_URL is a public domain, and the site of
// features.browser.mjs is on localhost, where every feature shares it.
// Bun runs this file: the real API with a made-up public address on another
// port, without the jobs that apps/server starts. Node loads it before the
// website: that one reads the domain rating from this API, and all else from
// the API of the site.

const RATING = "http://localhost:3000/api/admin/domain-rating";
const { OWN_API } = process.env;
const real = globalThis.fetch;

async function serve() {
	// Refuses the mail while MAIL_REFUSED is set, as a mail service can.
	globalThis.fetch = Object.assign((input, init) => {
		const { origin } = new URL(input instanceof Request ? input.url : input);
		return process.env.MAIL_REFUSED && origin === process.env.USESEND_URL
			? Promise.resolve(Response.json({ error: "refused" }, { status: 403 }))
			: real(input, init);
	}, real);
	const [{ app }, { connectMongo }] = await Promise.all([
		import("../../../packages/api/src/index.ts"),
		import("../../../packages/db/src/index.ts"),
	]);
	await connectMongo();
	globalThis.Bun.serve({
		fetch: async (request) => {
			const url = new URL(request.url);
			if (url.pathname === "/switches") {
				Object.assign(process.env, await request.json());
				return new Response("ok");
			}
			// apps/server mounts the API at /api.
			url.pathname = url.pathname.replace("/api/", "/");
			return app.fetch(new Request(url, request));
		},
		hostname: "127.0.0.1",
		port: new URL(OWN_API).port,
	});
}

if (globalThis.Bun) {
	await serve();
} else {
	globalThis.fetch = (input, init) =>
		String(input) === RATING
			? real(RATING.replace("http://localhost:3000", OWN_API), init)
			: real(input, init);
}
