// The made-up sites people link to in feature-reference-import.scenes.mjs, and
// the made-up model that sorts those links and writes the entries (#248).
// The import never looks at names ending in .example, so these end in
// example.org, which nobody can own.

import { readdirSync } from "node:fs";

/** The words the names of a view start with, so every view has new tools. */
const WORDS = {
	"1440-dark": { many: "Cedar", one: "Moss" },
	"1440-light": { many: "Pebble", one: "Tide" },
	"390-dark": { many: "Linen", one: "Reed" },
	"390-light": { many: "Amber", one: "Kelp" },
};
const SPACE = / /g;

function site(name, kind = "tool") {
	const slug = name.toLowerCase().replace(SPACE, "-");
	const host = `${slug}.example.org`;
	return { host, kind, name, slug, url: `https://${host}` };
}

/** Every site of one view. `kind` is what its page turns out to be. */
export function sitesOf(view) {
	const { many, one } = WORDS[view];
	return {
		article: site(`${one} Weekly`, "article"),
		broken: site(`${one} Storm`, "broken"),
		dead: site(`${one} Ghost`, "dead"),
		five: ["Cutter", "Sorter", "Timer", "Viewer", "Writer"].map((last) =>
			site(`${many} ${last}`)
		),
		inDeletedPost: site(`${one} Attic`),
		inHiddenPost: site(`${one} Cellar`),
		inLibrary: site(`${one} Shelf`),
		inPrivatePost: site(`${one} Vault`),
		inStack: site(`${one} Crate`),
		many,
		project: site(`${one} Board`),
		shop: site(`${one} Teapots`, "shop"),
		tool: site(`${one} Reader`),
	};
}

const SITES = new Map(
	Object.keys(WORDS)
		.flatMap((view) => Object.values(sitesOf(view)).flat())
		.filter((one) => one.host)
		.map((one) => [one.host, one])
);

const WORDS_OF_PAGE = {
	article: "A weekly letter with ten things that happened to agents.",
	shop: "Teapots made by hand. We send yours within three days.",
	tool: "Reads the log of an agent run, marks every step that failed and says which tool was called and what came back from it.",
};

function page({ kind, name }) {
	if (kind === "dead" || kind === "broken") {
		return new Response("<title>Nothing here</title>", {
			headers: { "content-type": "text/html" },
			status: kind === "dead" ? 404 : 500,
		});
	}
	const words = WORDS_OF_PAGE[kind];
	return new Response(
		`<!doctype html><html lang="en"><head><title>${name}</title><meta name="description" content="${words}"></head><body><main><h1>${name}</h1><p>${words}</p><p>It runs on your own computer, needs no account and is free to use.</p></main></body></html>`,
		{ headers: { "content-type": "text/html; charset=utf-8" } }
	);
}

/** Everything the import asked the model, in the order it came. */
export const asked = [];

const SORTS = "You sort links";
const WRITES = "You write catalog entries";
const ITEMS = /<items>\n([\s\S]*)\n<\/items>/;
const ADDRESS = /^URL: (\S+)/;
const siteAt = (url) => SITES.get(new URL(url).hostname);

const DECISIONS = {
	article: { type: "news" },
	tool: { kind: "tool", type: "catalog" },
};
const SKIP = { skipReason: "not relevant to builders", type: "skip" };

/** Links of other features are in the same run: those are never tools here. */
const sorted = (prompt) => ({
	items: JSON.parse(ITEMS.exec(prompt)[1]).map(({ id, url }) => ({
		id,
		...(DECISIONS[siteAt(url)?.kind] ?? SKIP),
	})),
});

function written(prompt) {
	const { name, url } = siteAt(ADDRESS.exec(prompt)[1]);
	return {
		body: {
			gettingStarted: "Point it at a folder of logs and open its page.",
			keyFeatures: [
				"Reads a whole night of runs at once",
				"Marks every step that failed",
				"Works without an account",
			],
			limitations: "It reads logs only and changes nothing in the agent.",
			overview: `${name} reads the log of an agent run. It marks every step that failed. Next to each one it shows the tool that was called and what came back.`,
			useCases: "People who let agents work at night and look in the morning.",
		},
		categories: ["Developer Tools"],
		confidence: 0.9,
		description: `${name} reads the log of an agent run and marks every step that failed. It is for people who let agents work while they sleep.`,
		homepageUrl: url,
		kind: "tool",
		name,
		pricing: "free",
		tagline: "Finds the step that failed in the log of an agent run",
		tags: ["agents", "logs"],
		verdict: "entry",
	};
}

const OWN = "feature-reference-import.outside.mjs";

/** The same host is the model of other features: what is theirs goes there. */
async function others(request) {
	for (const file of readdirSync(import.meta.dirname)) {
		if (file === OWN || !file.endsWith(".outside.mjs")) {
			continue;
		}
		const theirs = (await import(`./${file}`)).answers?.["opencode.ai"];
		if (theirs) {
			return theirs(request);
		}
	}
	return new Response("{}", { status: 400 });
}

async function model(request) {
	const { messages = [] } = await request
		.clone()
		.json()
		.catch(() => ({}));
	const [system, user] = messages.map((one) => String(one.content));
	const answer = [
		[SORTS, sorted],
		[WRITES, written],
	].find(([start]) => system?.startsWith(start))?.[1];
	if (!answer) {
		return others(request);
	}
	asked.push(user);
	return Response.json({
		choices: [
			{
				finish_reason: "stop",
				message: { content: JSON.stringify(answer(user)) },
			},
		],
		usage: { completion_tokens: 1, prompt_tokens: 1 },
	});
}

export const answers = {
	...Object.fromEntries(
		[...SITES.values()].map((one) => [one.host, () => page(one)])
	),
	"opencode.ai": model,
};
