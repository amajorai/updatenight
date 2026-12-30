/** Where the webhooks of a made-up member arrive (feature-webhooks.scenes.mjs). */
export const HOOKS = "hooks.log-lantern.example";
/** What arrived, as the server of the member would see it. */
export const arrived = [];

export const answers = {
	[HOOKS]: async (request) => {
		arrived.push({
			body: await request.text(),
			headers: Object.fromEntries(request.headers),
			path: new URL(request.url).pathname,
		});
		return new Response(null, {
			status: request.url.endsWith("/broken") ? 500 : 204,
		});
	},
};
