/** A made-up Discord for the private group of Pro (feature-pro-discord.scenes.mjs). */
export const GUILD = "100000000000000001";
export const ROLE = "100000000000000002";
const WHO = "100000000000000003";
/** What the group is like: who is in it, and whether they are banned. */
export const group = { banned: false, members: new Set() };

const json = (body, status = 200) => Response.json(body, { status });
const member = () => ({
	joined_at: "2026-12-01T10:00:00+00:00",
	roles: [ROLE],
});

export const answers = {
	"discord.com": (request) => {
		const url = new URL(request.url);
		const { pathname } = url;
		if (pathname === "/oauth2/authorize") {
			const back = new URL(url.searchParams.get("redirect_uri"));
			back.searchParams.set("state", url.searchParams.get("state"));
			const no = `${back}&error=access_denied`;
			back.searchParams.set("code", "made-up");
			return new Response(
				`<title>Made-up Discord</title><a href="${back}">Authorise</a> <a href="${no}">Cancel</a>`,
				{ headers: { "content-type": "text/html" } }
			);
		}
		if (pathname.endsWith("/oauth2/token")) {
			return json({
				access_token: "made-up",
				expires_in: 600,
				scope: "identify guilds.join",
			});
		}
		if (pathname.endsWith("/users/@me")) {
			return json({ global_name: "Cy of the night", id: WHO, username: "cy" });
		}
		if (request.method === "PUT" && pathname.endsWith(`/members/${WHO}`)) {
			if (group.banned) {
				return json({ code: 40_007, message: "banned" }, 403);
			}
			group.members.add(WHO);
			return json(member(), 201);
		}
		if (request.method === "GET" && pathname.endsWith(`/members/${WHO}`)) {
			return group.members.has(WHO)
				? json(member())
				: json({ code: 10_007, message: "Unknown Member" }, 404);
		}
		return new Response(null, { status: 204 });
	},
};
