/** The website and the mail service of a made-up team (feature-teams.scenes.mjs). */

export const DOMAIN = "kiln-tools.example";
export const MAIL_HOST = "send.kiln.example";

/** How the website is: "up" with the proof, "gone" without it, or "down". */
export const website = { state: "gone", token: "" };
/** The mail service: refuses every mail, and what it took. */
export const mail = { refuses: false, sent: [] };

function proof(request) {
	if (website.state === "down") {
		return new Response("Bad gateway", { status: 502 });
	}
	const asked = new URL(request.url).pathname;
	return website.state === "up" &&
		asked === "/.well-known/updatenight-verification.txt"
		? new Response(website.token, { headers: { "content-type": "text/plain" } })
		: new Response("<title>Kiln Tools</title>", {
				headers: { "content-type": "text/html" },
				status: 404,
			});
}

export const answers = {
	[DOMAIN]: proof,
	[`www.${DOMAIN}`]: proof,
	[MAIL_HOST]: async (request) => {
		if (mail.refuses) {
			return Response.json({ error: "made up" }, { status: 403 });
		}
		mail.sent.push(await request.json());
		return Response.json({ emailId: `made-up-${mail.sent.length}` });
	},
};
