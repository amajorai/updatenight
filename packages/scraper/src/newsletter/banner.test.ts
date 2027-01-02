import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import type { IssueStatus } from "@updatenight/types/newsletter";
import {
	type BannerDeps,
	backfillBanners,
	makeBannerAgain,
	makeFirstBanner,
	makeWaitingBanners,
	settleBanners,
} from "./banner.ts";
import type { BannerRow, StoredBanner } from "./banner-store.ts";
import { weeklyContentFixture } from "./select-fixtures.ts";

const FILE_NAME = /^newsletter\/weekly-a-[0-9a-f]{12}\.jpg$/;
const NOW = new Date("2026-12-05T02:00:00.000Z");

function issueRow(id: string, fields: Partial<BannerRow> = {}): BannerRow {
	return {
		banner: null,
		content: weeklyContentFixture(),
		id,
		kind: "weekly",
		periodKey: "2026-12-05",
		slug: `weekly-${id}`,
		status: "draft",
		...fields,
	};
}

function stored(take = 0): StoredBanner {
	return {
		alt: "Weekly digest",
		height: 630,
		madeAt: NOW,
		take,
		url: `https://pictures.example.com/old-${take}.jpg`,
		width: 1200,
	};
}

/** Issues in memory, and a drawing that is its own take in letters. */
function fake(rows: BannerRow[], overrides: Partial<BannerDeps> = {}) {
	const byId = new Map(rows.map((row) => [row.id, row]));
	const drawn: string[] = [];
	const lines: string[] = [];
	const uploads: string[] = [];
	const deps: BannerDeps = {
		draw: (input) => {
			drawn.push(`${input.seed} ${input.take}`);
			return Promise.resolve(Buffer.from(`${input.seed} ${input.take}`));
		},
		log: (line) => lines.push(line),
		now: () => NOW,
		pictures: () => Promise.resolve({ pictures: [], tiles: [] }),
		store: {
			find: (id) => {
				const row = byId.get(id);
				return Promise.resolve(row ? { ...row } : null);
			},
			logos: () => Promise.resolve(new Map()),
			// As the database does it: only when nothing changed since the read.
			save: (read, banner) => {
				const row = byId.get(read.id);
				if (
					!row ||
					row.status !== read.status ||
					row.banner?.url !== read.banner?.url
				) {
					return Promise.resolve(false);
				}
				row.banner = banner;
				return Promise.resolve(true);
			},
			waiting: ({ statuses }) =>
				Promise.resolve(
					[...byId.values()]
						.filter((row) => !row.banner && statuses.includes(row.status))
						.map((row) => row.id)
				),
		},
		upload: (_bytes, key) => {
			uploads.push(key);
			return Promise.resolve(`https://pictures.example.com/${key}`);
		},
		waitMs: 1000,
		...overrides,
	};
	return {
		bannerOf: (id: string) => byId.get(id)?.banner,
		deps,
		drawn,
		lines,
		setStatus: (id: string, status: IssueStatus) => {
			const row = byId.get(id);
			if (row) {
				row.status = status;
			}
		},
		uploads,
	};
}

describe("the first banner of an issue", () => {
	it("is drawn, kept in the bucket and written on the issue", async () => {
		const { bannerOf, deps, uploads } = fake([issueRow("a")]);
		const result = await makeFirstBanner("a", deps);
		expect(result.status).toBe("made");
		expect(uploads[0]).toMatch(FILE_NAME);
		expect(bannerOf("a")).toMatchObject({
			height: 630,
			madeAt: NOW,
			take: 0,
			url: `https://pictures.example.com/${uploads[0]}`,
			width: 1200,
		});
		expect(bannerOf("a")?.alt).toContain("5 December 2026");
		// What goes out to the admin page holds nothing of the server's own.
		expect(result).not.toHaveProperty("banner.take");
	});

	it("stays when there is one already", async () => {
		const { bannerOf, deps, drawn } = fake([
			issueRow("a", { banner: stored() }),
			issueRow("b", { banner: stored(), status: "sent" }),
		]);
		expect((await makeFirstBanner("a", deps)).status).toBe("kept");
		expect((await makeFirstBanner("b", deps)).status).toBe("kept");
		expect(drawn).toEqual([]);
		expect(bannerOf("b")).toEqual(stored());
	});

	it("is not made for a For You issue, nor while an issue goes out", async () => {
		const { deps, drawn } = fake([
			issueRow("a", { kind: "for-you" }),
			issueRow("b", { status: "sending" }),
			issueRow("c", { status: "skipped" }),
		]);
		for (const id of ["a", "b", "c"]) {
			expect((await makeFirstBanner(id, deps)).status).toBe("kept");
		}
		expect((await makeFirstBanner("none", deps)).status).toBe("missing");
		expect(drawn).toEqual([]);
	});

	it("is a reason and no error when the drawing fails", async () => {
		const { bannerOf, deps, lines, uploads } = fake([issueRow("a")], {
			draw: () => Promise.reject(new Error("no font")),
		});
		expect(await makeFirstBanner("a", deps)).toEqual({
			reason: "no font",
			status: "failed",
		});
		expect(uploads).toEqual([]);
		expect(bannerOf("a")).toBeNull();
		expect(lines.join()).toContain("no font");
	});

	it("is a reason when the bucket is missing or refuses the file", async () => {
		const none = fake([issueRow("a")], { upload: () => Promise.resolve(null) });
		expect(await makeFirstBanner("a", none.deps)).toMatchObject({
			reason: "no picture bucket is set",
		});
		const broken = fake([issueRow("a")], {
			upload: () => Promise.reject(new Error("bucket is full")),
		});
		expect(await makeFirstBanner("a", broken.deps)).toMatchObject({
			reason: "bucket is full",
		});
		expect(broken.bannerOf("a")).toBeNull();
	});

	it("gives up when it takes too long", async () => {
		const { deps } = fake([issueRow("a")], {
			pictures: () => new Promise(() => undefined),
			waitMs: 5,
		});
		expect(await makeFirstBanner("a", deps)).toMatchObject({
			reason: "it took too long",
			status: "failed",
		});
	});
});

describe("another banner", () => {
	it("is a new drawing with a new address", async () => {
		const { bannerOf, deps, drawn } = fake([issueRow("a")]);
		await makeBannerAgain("a", deps);
		const first = bannerOf("a")?.url;
		expect((await makeBannerAgain("a", deps)).status).toBe("made");
		expect(drawn).toEqual(["weekly-a 0", "weekly-a 1"]);
		expect(bannerOf("a")?.take).toBe(1);
		expect(bannerOf("a")?.url).not.toBe(first);
	});

	it("is never made once the issue goes out", async () => {
		for (const status of ["sending", "sent", "halted"] as const) {
			const { bannerOf, deps, drawn } = fake([
				issueRow("a", { banner: stored(), status }),
			]);
			expect((await makeBannerAgain("a", deps)).status).toBe("kept");
			expect(drawn).toEqual([]);
			expect(bannerOf("a")).toEqual(stored());
		}
	});

	it("is thrown away when the send began while it was drawn", async () => {
		const row = issueRow("a", { banner: stored() });
		const { bannerOf, deps, setStatus } = fake([row]);
		const { draw } = deps;
		deps.draw = (input) => {
			setStatus("a", "sending");
			return draw(input);
		};
		expect((await makeBannerAgain("a", deps)).status).toBe("kept");
		expect(bannerOf("a")).toEqual(stored());
	});

	it("leaves the old one when it fails", async () => {
		const { bannerOf, deps } = fake([issueRow("a", { banner: stored(3) })], {
			draw: () => Promise.reject(new Error("no font")),
		});
		expect((await makeBannerAgain("a", deps)).status).toBe("failed");
		expect(bannerOf("a")).toEqual(stored(3));
	});
});

describe("the banners of a tick", () => {
	it("are made in the background, once for two calls", async () => {
		const { bannerOf, deps, drawn } = fake([
			issueRow("tick-a"),
			issueRow("tick-b", { status: "sent" }),
		]);
		makeWaitingBanners(deps);
		makeWaitingBanners(deps);
		expect(drawn).toEqual([]);
		await settleBanners();
		expect(drawn).toEqual(["weekly-tick-a 0", "weekly-tick-b 0"]);
		expect(bannerOf("tick-b")).not.toBeNull();
		makeWaitingBanners(deps);
		await settleBanners();
		expect(drawn).toHaveLength(2);
	});

	it("are tried again at the next ticks, five times at most", async () => {
		let tries = 0;
		const { deps } = fake([issueRow("tick-broken")], {
			draw: () => {
				tries++;
				return Promise.reject(new Error("no font"));
			},
		});
		for (let tick = 0; tick < 8; tick++) {
			makeWaitingBanners(deps);
			// biome-ignore lint/performance/noAwaitInLoops: one tick after another
			await settleBanners();
		}
		expect(tries).toBe(5);
	});

	it("never throw, also when the database does not answer", async () => {
		const { deps, lines } = fake([]);
		deps.store.waiting = () => Promise.reject(new Error("database is gone"));
		makeWaitingBanners(deps);
		await settleBanners();
		expect(lines.join()).toContain("database is gone");
	});
});

describe("a banner that is saved", () => {
	it("is never drawn again by a tick or the command", async () => {
		const { bannerOf, deps, drawn, uploads } = fake([
			issueRow("saved-a", { banner: stored(2), status: "sent" }),
			issueRow("saved-b", { banner: stored(1) }),
		]);
		// Also when the list still names them, as after a late read.
		deps.store.waiting = () => Promise.resolve(["saved-a", "saved-b"]);
		makeWaitingBanners(deps);
		await settleBanners();
		expect(await backfillBanners(deps)).toEqual({ failed: 0, made: 0 });
		expect(drawn).toEqual([]);
		expect(uploads).toEqual([]);
		expect(bannerOf("saved-a")).toEqual(stored(2));
		expect(bannerOf("saved-b")).toEqual(stored(1));
	});
});

describe("the banners of past issues", () => {
	it("are made for the sent ones only, and a second run changes nothing", async () => {
		const { bannerOf, deps, drawn } = fake([
			issueRow("a", { status: "sent" }),
			issueRow("b", { banner: stored(), status: "sent" }),
			issueRow("c", { status: "sent" }),
			issueRow("d"),
		]);
		expect(await backfillBanners(deps)).toEqual({ failed: 0, made: 2 });
		const first = bannerOf("a");
		expect(bannerOf("b")).toEqual(stored());
		expect(bannerOf("d")).toBeNull();
		expect(await backfillBanners(deps)).toEqual({ failed: 0, made: 0 });
		expect(bannerOf("a")).toEqual(first);
		expect(drawn).toEqual(["weekly-a 0", "weekly-c 0"]);
	});

	it("go on after one that fails, which the next run makes", async () => {
		const { bannerOf, deps } = fake([
			issueRow("a", { status: "sent" }),
			issueRow("b", { status: "sent" }),
		]);
		const { draw } = deps;
		deps.draw = (input) =>
			input.seed === "weekly-a"
				? Promise.reject(new Error("no font"))
				: draw(input);
		expect(await backfillBanners(deps)).toEqual({ failed: 1, made: 1 });
		expect(bannerOf("b")).not.toBeNull();
		deps.draw = draw;
		expect(await backfillBanners(deps)).toEqual({ failed: 0, made: 1 });
		expect(bannerOf("a")).not.toBeNull();
	});
});
