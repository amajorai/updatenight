import { describe, expect, test } from "bun:test";
import type { PinnedTarget } from "../bulk/guarded-fetch.ts";
import {
	memoryCandidateStore,
	type StoredCandidate,
} from "./candidate-store.ts";
import { createFetchText } from "./http.ts";
import { startAutoScrapeScheduler, TICK_MS } from "./scheduler.ts";
import {
	mergeCandidates,
	ownerOfUrl,
	parseGithubTrending,
	showHnCandidate,
	showHnName,
	type TrendingCandidateInput,
} from "./trending-sources.ts";
import {
	collectTrendingTools,
	MAX_CHECKS_PER_RUN,
	type TrendingStepDeps,
} from "./trending-step.ts";
import type { YoutubeVideo } from "./youtube-rules.ts";

const NOW = new Date("2026-12-02T12:00:00Z");
const HOUR = 60 * 60 * 1000;

const TRENDING_HTML = `<div>
<article class="Box-row">
  <h2 class="h3 lh-condensed">
    <a data-hydro-click="{}" href="/backnotprop/plannotator" class="Link">
      <span class="text-normal">backnotprop /</span> plannotator</a></h2>
  <p class="col-9 color-fg-muted my-1">
    The workspace to stay in the loop &amp; on top of agents. </p>
  <span class="d-inline-block float-sm-right">1,222 stars this week</span>
</article>
<article class="Box-row"><h2><a href="/login">Sign in</a></h2></article>
</div>`;

describe("trending sources", () => {
	test("reads repos, descriptions and stars of a GitHub trending page", () => {
		expect(parseGithubTrending(TRENDING_HTML)).toEqual([
			{
				source: "github-trending",
				url: "https://github.com/backnotprop/plannotator",
				name: "plannotator",
				owner: "backnotprop",
				signal: 1222,
				description: "The workspace to stay in the loop & on top of agents.",
			},
		]);
	});

	test("the name of a Show HN post is the part before the separator", () => {
		expect(showHnName("Show HN: Plannotator – review agent plans")).toBe(
			"Plannotator"
		);
		expect(showHnName("Show HN: Tabby, an open coding assistant")).toBe(
			"Tabby"
		);
		expect(
			showHnName("Show HN: I made a thing that does a lot of stuff")
		).toBeNull();
		expect(showHnName("Ask HN: What do you use?")).toBeNull();
	});

	test("a Show HN post becomes a candidate with enough points and a link", () => {
		const item = {
			type: "story",
			score: 120,
			title: "Show HN: Plannotator – review agent plans",
			url: "https://github.com/backnotprop/plannotator",
		};
		expect(showHnCandidate(item)).toMatchObject({
			source: "show-hn",
			name: "Plannotator",
			owner: "backnotprop",
			signal: 120,
		});
		expect(showHnCandidate({ ...item, score: 10 })).toBeNull();
		expect(showHnCandidate({ ...item, url: undefined })).toBeNull();
		expect(showHnCandidate({ ...item, dead: true })).toBeNull();
	});

	test("a project subdomain names the owner, not the host", () => {
		expect(ownerOfUrl("https://device.github.io/app")).toBe("device");
		expect(ownerOfUrl("https://www.acme.dev/")).toBe("acme");
		expect(ownerOfUrl("https://github.com/acme/tool")).toBe("acme");
	});

	test("one candidate per address, the strongest signal wins", () => {
		const a: TrendingCandidateInput = {
			source: "show-hn",
			url: "https://x.dev/",
			name: "X",
			signal: 80,
		};
		const merged = mergeCandidates([
			[a],
			[{ ...a, source: "github-trending", signal: 300 }],
		]);
		expect(merged).toHaveLength(1);
		expect(merged[0]).toMatchObject({ signal: 300, source: "github-trending" });
	});
});

function videos(name: string, count: number, channels: number): YoutubeVideo[] {
	return Array.from({ length: count }, (_, index) => ({
		id: `${name}-${index}`,
		title: `${name} full tutorial ${index}`,
		channelId: `UC${name}${index % channels}`,
		channelName: `${name} fan ${index % channels}`,
	}));
}

function candidate(name: string, signal = 100): TrendingCandidateInput {
	return {
		source: "github-trending",
		url: `https://github.com/acme/${name.toLowerCase()}`,
		name,
		owner: "acme",
		signal,
	};
}

function stepDeps(
	store: ReturnType<typeof memoryCandidateStore>,
	found: Record<string, YoutubeVideo[] | Error>,
	overrides: Partial<TrendingStepDeps> = {}
): TrendingStepDeps & { queries: string[] } {
	const queries: string[] = [];
	return {
		queries,
		now: NOW,
		rules: { minVideos: 5, minChannels: 3 },
		store,
		inCatalog: () => false,
		keep: async () => undefined,
		pause: async () => undefined,
		searchVideos: (query) => {
			queries.push(query);
			const answer = found[query];
			if (answer instanceof Error) {
				return Promise.reject(answer);
			}
			return Promise.resolve(answer ?? []);
		},
		...overrides,
	};
}

describe("trending step", () => {
	test("a tool with enough videos qualifies and becomes a trending message", async () => {
		const store = memoryCandidateStore();
		const deps = stepDeps(store, {
			'"plannotator"': videos("Plannotator", 6, 4),
			'"quietlib"': videos("Quietlib", 2, 2),
		});
		const { messages, stats } = await collectTrendingTools(
			deps,
			[candidate("Plannotator", 900), candidate("Quietlib")],
			[]
		);
		expect(stats).toMatchObject({ seen: 2, searched: 2, qualified: 1 });
		expect(messages).toHaveLength(1);
		expect(messages[0]).toMatchObject({
			kind: "trending",
			onlyUrl: "https://github.com/acme/plannotator",
			channelName: "trending-github-trending",
		});
		expect(messages[0]?.text).toContain("6 YouTube videos from 4 channels");
		const saved = store.all();
		expect(saved.find((item) => item.name === "Plannotator")?.state).toBe(
			"qualified"
		);
		expect(saved.find((item) => item.name === "Quietlib")).toMatchObject({
			state: "waiting",
			videosFound: 2,
			checks: 1,
		});
	});

	test("a qualified tool that could not be stored is found again by the next run", async () => {
		const store = memoryCandidateStore();
		const found = { '"plannotator"': videos("Plannotator", 6, 4) };
		const broken = stepDeps(store, found, {
			keep: () => Promise.reject(new Error("the database is away")),
		});
		await expect(
			collectTrendingTools(broken, [candidate("Plannotator")], [])
		).rejects.toThrow("the database is away");
		expect(store.all()[0]?.state).toBe("waiting");

		const kept: string[] = [];
		const next = stepDeps(store, found, {
			keep: (messages) => {
				kept.push(...messages.map((message) => message.id));
				return Promise.resolve();
			},
		});
		await collectTrendingTools(next, [], []);
		expect(kept).toEqual(["trending:https://github.com/acme/plannotator"]);
		expect(store.all()[0]?.state).toBe("qualified");
	});

	test("a waiting tool is searched again only after the recheck time", async () => {
		const store = memoryCandidateStore();
		const found = { '"quietlib"': videos("Quietlib", 1, 1) };
		await collectTrendingTools(
			stepDeps(store, found),
			[candidate("Quietlib")],
			[]
		);
		const soon = stepDeps(store, found, {
			now: new Date(NOW.getTime() + 2 * HOUR),
		});
		await collectTrendingTools(soon, [], []);
		expect(soon.queries).toEqual([]);
		const later = stepDeps(
			store,
			{ '"quietlib"': videos("Quietlib", 5, 3) },
			{ now: new Date(NOW.getTime() + 21 * HOUR) }
		);
		const { messages } = await collectTrendingTools(later, [], []);
		expect(later.queries).toEqual(['"quietlib"']);
		expect(messages).toHaveLength(1);
	});

	test("tools in the catalog are never searched; old ones retire", async () => {
		const old: StoredCandidate = {
			...candidate("Oldtool"),
			url: "https://github.com/acme/oldtool",
			firstSeenAt: new Date(NOW.getTime() - 15 * 24 * HOUR),
			lastSeenAt: NOW,
			state: "waiting",
			checks: 3,
			channels: 0,
			videos: [],
			videosFound: 0,
		};
		const store = memoryCandidateStore([old]);
		const deps = stepDeps(
			store,
			{},
			{
				inCatalog: (url) => url.endsWith("/known"),
			}
		);
		const { stats } = await collectTrendingTools(
			deps,
			[candidate("Known")],
			[]
		);
		expect(deps.queries).toEqual([]);
		expect(stats).toMatchObject({ known: 1, retired: 1, searched: 0 });
		expect(
			store
				.all()
				.map((item) => item.state)
				.sort()
		).toEqual(["known", "rejected"]);
	});

	test("a failed search is recorded and tried again next time", async () => {
		const store = memoryCandidateStore();
		const deps = stepDeps(store, {
			'"plannotator"': new Error("YouTube search answered 429"),
		});
		const { stats } = await collectTrendingTools(
			deps,
			[candidate("Plannotator")],
			[]
		);
		expect(stats.searchErrors).toBe(1);
		expect(store.all()[0]).toMatchObject({
			state: "waiting",
			lastError: "YouTube search answered 429",
		});
	});

	test("at most MAX_CHECKS_PER_RUN searches, strongest first", async () => {
		const store = memoryCandidateStore();
		const many = Array.from({ length: MAX_CHECKS_PER_RUN + 5 }, (_, index) =>
			candidate(`Tool${index}x`, index)
		);
		const deps = stepDeps(store, {});
		await collectTrendingTools(deps, many, []);
		expect(deps.queries).toHaveLength(MAX_CHECKS_PER_RUN);
		expect(deps.queries[0]).toBe(`"tool${MAX_CHECKS_PER_RUN + 4}x"`);
	});
});

describe("guarded fetch for the automatic scrape", () => {
	test("checks every redirect hop and turns a POST into a GET on 302", async () => {
		const resolved: string[] = [];
		const sent: Array<{ method?: string; url: string }> = [];
		const fetchText = createFetchText({
			resolve: (url) => {
				resolved.push(url);
				return Promise.resolve({
					url: new URL(url),
					address: { address: "93.184.216.34", family: 4 },
				} satisfies PinnedTarget);
			},
			send: (target, request) => {
				sent.push({ url: target.url.href, method: request.method });
				const first = sent.length === 1;
				return Promise.resolve({
					status: first ? 302 : 200,
					headers: (first ? { location: "/next" } : {}) as Record<
						string,
						string
					>,
					body: new TextEncoder().encode(first ? "" : "ok"),
					url: target.url.href,
				});
			},
		});
		const answer = await fetchText("https://example.com/start", {
			method: "POST",
			body: "{}",
		});
		expect(answer).toEqual({
			status: 200,
			text: "ok",
			url: "https://example.com/next",
		});
		expect(resolved).toEqual([
			"https://example.com/start",
			"https://example.com/next",
		]);
		expect(sent.map((item) => item.method)).toEqual(["POST", "GET"]);
	});

	test("a refused address stops the request", async () => {
		const fetchText = createFetchText({
			resolve: () => Promise.reject(new Error("not a public address")),
		});
		await expect(fetchText("https://127.0.0.1/")).rejects.toThrow(
			"not a public address"
		);
	});
});

describe("scheduler", () => {
	function timers() {
		const set: Array<{ ms: number; work: () => void }> = [];
		return {
			set,
			setTimer: (work: () => void, ms: number) => {
				set.push({ work, ms });
				return {};
			},
			clearTimer: () => undefined,
		};
	}

	test("stays off unless enabled, and logs a wrong setting", () => {
		const lines: string[] = [];
		const clock = timers();
		const deps = {
			...clock,
			log: (line: string) => lines.push(line),
			runIfDue: async () => true,
		};
		expect(startAutoScrapeScheduler({}, deps)).toBeNull();
		expect(
			startAutoScrapeScheduler({ AUTO_SCRAPE_ENABLED: "maybe" }, deps)
		).toBeNull();
		expect(lines[0]).toContain("AUTO_SCRAPE_ENABLED");
		expect(clock.set).toHaveLength(0);
	});

	test("looks after start, then every tick, and survives a failed look", async () => {
		const clock = timers();
		const lines: string[] = [];
		let looks = 0;
		const scheduler = startAutoScrapeScheduler(
			{ AUTO_SCRAPE_ENABLED: "true" },
			{
				...clock,
				log: (line) => lines.push(line),
				runIfDue: () => {
					looks++;
					return Promise.reject(new Error("database down"));
				},
			}
		);
		expect(scheduler).not.toBeNull();
		clock.set[0]?.work();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(looks).toBe(1);
		expect(lines.some((line) => line.includes("database down"))).toBe(true);
		expect(clock.set[1]?.ms).toBe(TICK_MS);
		scheduler?.stop();
	});
});
