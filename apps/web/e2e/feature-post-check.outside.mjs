// The made-up model of the automatic post check. It reads the new posts of
// every feature that plays at the same time, so it lets all of them through
// and holds only the words below. No model is called and no key is real.

const HOST = "post-check.example";

/** What a post says, and how the model takes it. */
export const SCAM =
	"Win a free phone tonight: send ten coins first and two phones come back";
export const RUDE = "Nobody wants you here, delete your account";
export const RIDDLE = "The model answers this one with nonsense";
export const DOWN = "The model is down for this one";

/** What the admin reads next to a held post. */
export const SCAM_WHY = "Asks for coins first and promises a prize.";
export const RUDE_WHY = "Attacks the person who asked.";

const answer = (content) =>
	Response.json({
		choices: [{ finish_reason: "stop", message: { content } }],
		usage: {},
	});
const verdict = (hold, reason = null, why = null) =>
	answer(JSON.stringify({ hold, reason, why }));

async function model(request) {
	const { messages } = await request.json();
	// The rules in the system message name spam too; only the post counts.
	const asked = messages
		.filter(({ role }) => role !== "system")
		.map(({ content }) => content)
		.join("\n");
	if (asked.includes(DOWN)) {
		// A status that is not tried again, so the other posts need not wait.
		return new Response(null, { status: 400 });
	}
	if (asked.includes(RIDDLE)) {
		return answer("I would rather talk about the weather.");
	}
	if (asked.includes(SCAM)) {
		return verdict(true, "spam", SCAM_WHY);
	}
	if (asked.includes(RUDE)) {
		return verdict(true, "harassment", RUDE_WHY);
	}
	return verdict(false);
}

export const answers = { [HOST]: model };

const CONFIG_FILE = /post-check.config\.ts$/;
const ADDRESS = "source.OPENCODE_BASE_URL?.trim()";

// The AI chat has the same setting for its own made-up model, so in the API
// the address of the check is changed where it is read.
globalThis.Bun?.plugin({
	name: "post-check-model",
	setup(build) {
		build.onLoad({ filter: CONFIG_FILE }, async (file) => {
			const code = await globalThis.Bun.file(file.path).text();
			if (!code.includes(ADDRESS)) {
				throw new Error("the address of the model is read another way");
			}
			return {
				contents: code.replace(ADDRESS, `"https://${HOST}/v1"`),
				loader: "ts",
			};
		});
	},
});
