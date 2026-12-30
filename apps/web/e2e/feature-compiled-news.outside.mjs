// The made-up news sites, their feeds and the model behind the articles that
// are compiled from several sources (#120). No model is called, no key is real
// and every name is made up.

export const MODEL_HOST = "model.compiled.example";
const PRESS = "harbour-press.example";
const DAILY = "tide-daily.example";
export const FEEDS = [PRESS, DAILY].map((host) => `https://${host}/feed.xml`);
const MINUTE = 60_000;

/** What the maker, the press and the readers say; `who` made `what`. */
const maker = (who, what) =>
	`Today we are releasing ${what}, the newest version of our build tool for large TypeScript projects. The compiler was rewritten in Rust over 14 months by a team of six people at ${who}. In our own repository a cold build went from 92 seconds to 11 seconds, and memory use fell by 40 percent. ${what} reads the same configuration file as before, so most teams can upgrade by changing one line in their package file. Plugins written for the old interface need a small wrapper, which we publish today as a separate package. The old version keeps getting security fixes until June 2027. We want to thank the 310 people who tried the beta and sent us bug reports. The source code stays under the MIT license, and the hosted cache is free for public repositories.`;
const press = (who, what) =>
	`${who}, the company behind a popular bundler, shipped a major upgrade on Monday. ${what} drops the JavaScript core in favour of Rust, following rivals that made the same move last year. The chief executive said the hosted cache will cost 20 dollars per seat each month for private work. Analysts see the paid cache as the real product, because the tool itself has never earned money. Two early customers told us that their continuous integration bills fell by about a third after the switch. Not everything works yet: Windows support is marked experimental, and the company gave no date for a stable release there. The company raised 25 million dollars in March and employs 48 people in two cities by the sea. Competitors have cut their prices twice since the summer.`;
const daily = (who) =>
	`Developers on several forums spent the afternoon trying the fresh bundler from ${who}. Most posts praise how quickly it starts, while a few complain about plugins that crash without a helpful message. One maintainer of a widely used framework wrote that support would land within 2 weeks. Another reader measured a build of a medium shop front and saw it finish in 4 seconds instead of 19. The loudest criticism concerns the price of remote caching, which some small studios call too high. Moderators collected the known problems in a pinned thread, and employees of the company answered questions there until late in the evening. Several people asked for a longer support window for the previous release.`;

/**
 * The stories, by what the job makes of each. Only the text of `good` ever
 * shows on a page, so the others hold the same reports under other names.
 */
export const STORIES = {
	/** The model breaks off in the middle of its answer, every time. */
	cut: {
		name: "Cove Editor Notes",
		summary:
			"The made-up editor now puts the pull requests that need care on top.",
		title: "Cove Editor learns to sort pull requests by danger",
		url: "https://cove-editor.example/sort-by-danger",
		who: "Cove Editor",
	},
	/** The page of the second source is gone. */
	dead: {
		name: "Tide Cloud Journal",
		summary: "The made-up host runs its machines on wind after midnight.",
		title: "Tide Cloud moves its night servers to wind power",
		url: "https://tide-cloud.example/wind",
		who: "Tide Cloud",
	},
	/** The model answers with an error. */
	down: {
		name: "Pier Registry Blog",
		summary: "The made-up registry puts a signature on all it hands out.",
		title: "Pier Registry starts signing every package it serves",
		url: "https://pier-registry.example/signing",
		who: "Pier Registry",
	},
	good: {
		name: "Harbour Tools Engineering Blog",
		summary:
			"The made-up build tool is much faster and keeps its old settings files.",
		title: "Harbour Tools publishes Rope 3 with a compiler rewritten in Rust",
		url: "https://harbour-tools.example/rope-3",
		what: "Rope 3",
		who: "Harbour Tools",
	},
	/** Nobody else reports it. */
	one: {
		name: "Lantern Lab",
		summary: "The made-up lab shows the oddest messages of forty years.",
		title: "Lantern Lab opens a free museum of strange error messages",
		url: "https://lantern-lab.example/museum",
		who: "Lantern Lab",
	},
	/** The last sentence of the model has a number no source gives. */
	wrong: {
		name: "Buoy Database News",
		summary: "The made-up database brings a lost table back while you wait.",
		title: "Buoy Database promises backups that restore in seconds",
		url: "https://buoy-database.example/backups",
		who: "Buoy Database",
	},
};

const { good, one, ...others } = STORIES;
const repeatOf = (host, key) => `https://${host}/${key}`;

/** The three reports of the good story, in the order the job reads them. */
export const SOURCES = [
	{ name: good.name, url: good.url },
	{ name: PRESS, url: repeatOf(PRESS, "good") },
	{ name: DAILY, url: repeatOf(DAILY, "good") },
];

/** What the model writes: `[text, the numbers of its sources]`. */
export const ARTICLE = [
	[
		[
			"Harbour Tools has published Rope 3, a build tool for TypeScript whose core is now written in Rust instead of JavaScript.",
			[1, 2],
		],
		[
			"According to its own measurements, a cold build that used to need 92 seconds now ends after 11.",
			[1],
		],
		[
			"Existing settings files still work, although older plugins must be wrapped with an extra package.",
			[1],
		],
		[
			"A reader who tried it on a shop front of medium size reports 4 seconds where the old version took 19.",
			[3],
		],
	],
	[
		[
			"Remote caching costs nothing for open repositories, while private teams pay 20 dollars a month for every seat, which small studios find expensive.",
			[1, 2, 3],
		],
		[
			"Windows remains an experiment for now, and no stable date was given.",
			[2],
		],
		[
			"Anyone who stays on the previous version receives security patches up to June 2027.",
			[1],
		],
	],
];

const answerOf = (article) =>
	JSON.stringify({
		paragraphs: article.map((sentences) => ({
			sentences: sentences.map(([text, sources]) => ({
				sources: sources.map(String),
				text,
			})),
		})),
	});

/** The same article for a story with two sources, by another maker. */
const twoSources = (who) =>
	ARTICLE.map((sentences) =>
		sentences
			.filter(([, sources]) => !sources.includes(3))
			.map(([text, sources]) => [
				text.replace("Harbour Tools", who).replace("Rope 3", `${who} 3`),
				sources,
			])
	);

/** Every question the model was asked, as one text each. */
export const asked = [];

const say = (content, finish_reason = "stop") =>
	Response.json({
		choices: [{ finish_reason, message: { content, role: "assistant" } }],
		usage: { completion_tokens: 300, prompt_tokens: 1200 },
	});

async function model(request) {
	const { messages } = await request.json();
	const question = messages.map(({ content }) => content).join("\n");
	asked.push(question);
	const about = (story) => question.includes(story.title);
	if (about(good)) {
		return say(answerOf(ARTICLE));
	}
	if (about(others.cut)) {
		const whole = answerOf(twoSources(others.cut.who));
		return say(
			whole.slice(0, whole.indexOf("Existing settings") + 30),
			"length"
		);
	}
	if (about(others.wrong)) {
		const article = twoSources(others.wrong.who);
		article.push([["The company expects 900 new teams this year.", [2]]]);
		return say(answerOf(article));
	}
	if (about(others.down)) {
		return Response.json({ error: "made-up trouble" }, { status: 400 });
	}
	// Any other question of the run: nothing worth keeping.
	return say('{"items":[]}');
}

function page(title, text) {
	return new Response(
		`<!doctype html><html lang="en"><head><title>${title}</title></head><body><main><article><h1>${title}</h1><p>${text}</p></article></main></body></html>`,
		{ headers: { "content-type": "text/html; charset=utf-8" } }
	);
}

/** A feed whose stories came out `minutes` ago, whenever it is asked. */
function feed(name, items) {
	const rows = items.map(
		({ link, minutes, summary, title }) =>
			`<item><title>${title}</title><link>${link}</link><pubDate>${new Date(Date.now() - minutes * MINUTE).toUTCString()}</pubDate><description>${summary}</description></item>`
	);
	return new Response(
		`<?xml version="1.0"?><rss version="2.0"><channel><title>${name}</title>${rows.join("")}</channel></rss>`,
		{ headers: { "content-type": "application/rss+xml; charset=utf-8" } }
	);
}

const nothing = () => new Response("Not found", { status: 404 });

const PAGES = new Map([
	[
		FEEDS[0],
		() =>
			feed(
				"Harbour Press",
				Object.entries({ good, ...others }).map(([key, story]) => ({
					link: repeatOf(PRESS, key),
					minutes: 20,
					summary: story.summary,
					title: story.title,
				}))
			),
	],
	[
		FEEDS[1],
		() =>
			feed("Tide Daily", [
				{
					link: repeatOf(DAILY, "good"),
					minutes: 10,
					summary: good.summary,
					title: "Rope 3 from Harbour Tools has a compiler rewritten in Rust",
				},
			]),
	],
	[
		repeatOf(DAILY, "good"),
		() => page("What people say about the new Rope", daily(good.who)),
	],
]);
for (const [key, story] of Object.entries(STORIES)) {
	const { title, url, who, what = `${who} 3` } = story;
	PAGES.set(url, () => page(title, maker(who, what)));
	if (story !== one && story !== others.dead) {
		PAGES.set(repeatOf(PRESS, key), () => page(title, press(who, what)));
	}
}

const site = ({ url }) => (PAGES.get(url) ?? nothing)();

/** The answers by host name, for outside.mjs. */
export const answers = {
	[MODEL_HOST]: model,
	...Object.fromEntries(
		[...PAGES.keys()].map((address) => [new URL(address).hostname, site])
	),
};
