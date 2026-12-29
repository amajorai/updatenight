/** One story as two outlets report it, and an article about it. Tests only. */
import type { SourceContent } from "../bulk/content.ts";

export const BLOG_URL = "https://acme.dev/blog/rocket-3";
export const PRESS_URL = "https://press.example/acme-rocket";
export const THIRD_URL = "https://daily.example/rocket";

export const BLOG_TEXT =
	"Today we are releasing Rocket 3, the newest version of our build tool for large TypeScript projects. The compiler was rewritten in Rust over 14 months by a team of six people. In our own repository a cold build went from 92 seconds to 11 seconds, and memory use fell by 40 percent. Rocket 3 reads the same configuration file as Rocket 2, so most teams can upgrade by changing one line in their package file. Plugins written for the old interface need a small wrapper, which we publish today as a separate package. The old version keeps getting security fixes until June 2027. We want to thank the 310 people who tried the beta and sent us bug reports. The source code stays under the MIT license, and the hosted cache is free for public repositories.";

export const PRESS_TEXT =
	"Acme, the company behind a popular bundler, shipped a major upgrade on Monday. Rocket 3 drops the JavaScript core in favour of Rust, following rivals that made the same move last year. Chief executive Dana Reyes said the hosted cache will cost 20 dollars per seat each month for private work. Analysts see the paid cache as the real product, because the tool itself has never earned money. Two early customers told us that their continuous integration bills fell by about a third after the switch. Not everything works yet: Windows support is marked experimental, and the company gave no date for a stable release there. Acme raised 25 million dollars in March and employs 48 people in Berlin and Toronto. Competitors have cut their prices twice since the summer.";

export const THIRD_TEXT =
	"Developers on several forums spent the afternoon trying the fresh bundler from Acme. Most posts praise how quickly it starts, while a few complain about plugins that crash without a helpful message. One maintainer of a widely used framework wrote that support would land within 2 weeks. Another reader measured a build of a medium shop front and saw it finish in 4 seconds instead of 19. The loudest criticism concerns the price of remote caching, which some small studios call too high. Moderators collected the known problems in a pinned thread, and employees of the company answered questions there until late in the evening. Several people asked for a longer support window for the previous release.";

const PAGES: Record<string, { text: string; title: string }> = {
	[BLOG_URL]: { text: BLOG_TEXT, title: "Rocket 3 is here" },
	[PRESS_URL]: { text: PRESS_TEXT, title: "Acme moves its bundler to Rust" },
	[THIRD_URL]: { text: THIRD_TEXT, title: "What people say about Rocket 3" },
};

export function page(url: string): SourceContent {
	const found = PAGES[url];
	return found
		? { meta: { title: found.title }, state: "ok", text: found.text, url }
		: { meta: {}, state: "dead", text: "", url };
}

/** A fresh copy of a good answer, for a test to break. */
export function goodAnswer() {
	return {
		paragraphs: [
			{
				sentences: [
					{
						text: "Acme has published Rocket 3, a build tool for TypeScript whose core is now written in Rust instead of JavaScript.",
						sources: ["1", "2"],
					},
					{
						text: "According to its own measurements, a cold build that used to need 92 seconds now ends after 11.",
						sources: ["1"],
					},
					{
						text: "Existing settings files still work, although older plugins must be wrapped with an extra package.",
						sources: ["1"],
					},
					{
						text: "The first users report that automated checks have become noticeably cheaper for them since they moved over.",
						sources: ["2"],
					},
				],
			},
			{
				sentences: [
					{
						text: "Remote caching costs nothing for open repositories, while private teams pay 20 dollars a month for every seat.",
						sources: ["1", "2"],
					},
					{
						text: "Windows remains an experiment for now, and no stable date was given.",
						sources: ["2"],
					},
					{
						text: "Anyone who stays on the previous version receives security patches up to June 2027.",
						sources: ["1"],
					},
				],
			},
		],
	};
}
