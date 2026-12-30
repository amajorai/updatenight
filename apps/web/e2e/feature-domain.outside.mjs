/** The website of a made-up project (feature-domain.scenes.mjs). */
export const DOMAIN = "log-lantern.example";
export const website = { token: "" };

export const answers = {
	[DOMAIN]: (request) =>
		new URL(request.url).pathname ===
			"/.well-known/updatenight-verification.txt" && website.token
			? new Response(website.token, {
					headers: { "content-type": "text/plain" },
				})
			: new Response("<title>Log Lantern</title>", {
					headers: { "content-type": "text/html" },
					status: 404,
				}),
};
