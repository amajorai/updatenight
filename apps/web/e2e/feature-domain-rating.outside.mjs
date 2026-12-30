// Open Page Rank, made up: it gives the answer a scene of
// feature-domain-rating.scenes.mjs put in `source`, and keeps what it was
// asked. The mail goes to the made-up service of feature-newsletter.outside.mjs.

/** The made-up domain whose score is asked for. */
export const DOMAIN = "lantern-night.example";
/** The day the source says it measured. */
export const AS_OF = "2026-12-01";

const refusal = (status, type) => () =>
	Response.json({ error: { message: "made up", type } }, { status });

const about = (result) => () =>
	Response.json({ as_of: AS_OF, results: [{ domain: DOMAIN, ...result }] });

export const says = {
	addressRefused: refusal(403, "address_error"),
	down: () => new Response("Service Unavailable", { status: 503 }),
	keyRefused: refusal(401, "authentication_error"),
	noScore: about({ found: false, open_page_rank: null }),
	otherShape: () => Response.json({ score: "9.9" }),
	score: (score) =>
		about({
			found: true,
			open_page_rank: score,
			rank: 1_204_511,
			referring_domains: 312,
		}),
	tooMany: refusal(429, "rate_limit_error"),
};

export const source = { answer: says.down, asked: [] };

export const answers = {
	"openpagerank.keywordseverywhere.com": async (request) => {
		source.asked.push({
			address: `${request.method} ${request.url}`,
			authorization: request.headers.get("authorization"),
			body: await request.json(),
		});
		return source.answer();
	},
};
