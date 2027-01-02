// Every picture and video of a story and a catalog entry (#247): the gallery
// on its page, the viewer, and the row in the feeds.

import { MEDIA } from "./feature-media.outside.mjs";
import { mongoJson } from "./real-site.stack.mjs";

const image = (width, height, nr, sized = true) => ({
	kind: "image",
	url: `${MEDIA}/${width}x${height}-${nr}.png`,
	...(sized && { height, width }),
});
const video = {
	alt: "The log reader at work",
	height: 180,
	kind: "video",
	poster: `${MEDIA}/320x180-90.png`,
	url: `${MEDIA}/clip.webm`,
	width: 320,
};
const youtube = {
	kind: "embed",
	poster: "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg",
	url: "https://www.youtube.com/watch?v=aaaaaaaaaaa",
};
const missing = { kind: "image", url: `${MEDIA}/missing.png` };

/** One story and one entry for each of these lists. */
const LISTS = {
	broken: [missing, { ...missing, url: `${MEDIA}/missing-2.png` }],
	five: [
		image(1200, 675, 1),
		image(600, 1300, 2),
		image(1600, 400, 3),
		missing,
		image(800, 800, 4, false),
	],
	mixed: [video, youtube, image(1200, 675, 5), image(900, 1200, 6)],
	none: [],
	one: [image(1200, 675, 7)],
	"twenty-four": Array.from({ length: 24 }, (_, at) => image(1200, 675, at)),
	two: [image(1200, 675, 8), image(1200, 675, 9)],
	"odd-still": [{ ...video, poster: `${MEDIA}/600x1300-91.png` }],
};

/** Copies a story and an entry of each kind, and gives them the media. */
export function prepare({ news }) {
	return mongoJson(`
		const lists = ${JSON.stringify(LISTS)};
		const story = db.news.findOne({ _id: ObjectId("${news}") });
		const made = { mcp: {}, news: {}, skill: {}, tool: {} };
		const now = Date.now();
		Object.entries(lists).forEach(([name, media], at) => {
			const _id = new ObjectId();
			const url = "https://example.com/media-" + name;
			db.news.insertOne({
				...story, _id, media, sourceKey: url, sourceUrl: url,
				postedAt: new Date(now - at * 1000), ingestedAt: new Date(now - at * 1000),
				title: "A story with media: " + name,
			});
			made.news[name] = String(_id);
			for (const kind of ["mcp", "skill", "tool"]) {
				const entry = db.entries.findOne({ slug: "harbour-" + kind + "-1" });
				const slug = "gallery-" + kind + "-" + name;
				db.entries.insertOne({
					...entry, _id: new ObjectId(), homepageUrl: url + kind, media,
					name: "Gallery " + kind + " " + name, slug, viewCount: 500 - at,
				});
				made[kind][name] = slug;
			}
		});
		JSON.stringify(made)`);
}

const gallery = (page) =>
	page.getByRole("region", { name: /^Pictures and videos/ });
const front = (page) =>
	gallery(page).locator("[data-slot='carousel-item']:not([inert])");
const viewer = (page) => page.locator(".un-lb-content");
/** WebKit on Linux plays no clip that `route` answers: it shows the still. */
const plays = (page) =>
	page.context().browser().browserType().name() !== "webkit";

/** Fails unless the picture on show came through the site's own optimizer. */
async function loaded(page) {
	const picture = front(page).locator("img");
	await picture.first().waitFor();
	await page.waitForFunction(() => {
		const shown = document.querySelector(
			"[data-slot='carousel-item']:not([inert]) img"
		);
		return shown?.complete && shown.naturalWidth > 0;
	});
	const source = await picture.first().evaluate((one) => one.currentSrc);
	if (!source.includes("/_next/image")) {
		throw new Error(`the optimizer did not give the picture: ${source}`);
	}
}

const until = (page, check, words) =>
	page.waitForFunction(check, null, { timeout: 8000 }).catch(() => {
		throw new Error(words);
	});
const playing = () => {
	const video = document.querySelector(
		"[aria-roledescription=carousel] video, [role=region] video"
	);
	return video && !video.paused && video.muted && video.currentTime > 0;
};
const stopped = () => {
	const video = document.querySelector(
		"[aria-roledescription=carousel] video, [role=region] video"
	);
	return video?.paused;
};

export const scenes = [
	{
		name: "story-five",
		play: async ({ open, page, shot, site, view }) => {
			await open(`/news/${site.media.news.five}`);
			await loaded(page);
			await shot("1-wide");
			await page.getByRole("button", { name: "Show picture 2" }).click();
			await page.waitForTimeout(500);
			await loaded(page);
			await shot("2-tall");
			await front(page).locator(".un-lb-trigger").focus();
			await page.keyboard.press("ArrowRight");
			await page.waitForTimeout(500);
			await shot("3-very-wide-by-key");
			await page.keyboard.press("ArrowRight");
			await page.waitForTimeout(1500);
			await shot("4-after-the-broken-one");
			if (await page.getByRole("button", { name: "Show picture 5" }).count()) {
				throw new Error("the broken picture is still in the gallery");
			}
			await open(`/news/${site.media.news.five}`);
			await loaded(page);
			await front(page).locator(".un-lb-trigger").click();
			await viewer(page).waitFor();
			// The broken one leaves the viewer too.
			await viewer(page).getByText("1 of 4").waitFor();
			await shot("5-viewer");
			await page.keyboard.press("ArrowRight");
			await viewer(page).getByText("2 of 4").waitFor();
			await shot("6-viewer-next");
			if (view.width < 500) {
				// Back closes the viewer, Forward opens it again.
				await page.goBack();
				await viewer(page).waitFor({ state: "hidden" });
				await page.goForward();
				await viewer(page).getByText("2 of 4").waitFor();
				await viewer(page).getByRole("button", { name: "Close" }).click();
			} else {
				await page.keyboard.press("Escape");
			}
			await viewer(page).waitFor({ state: "hidden" });
			await page.waitForTimeout(500);
			await gallery(page).waitFor();
		},
	},
	{
		context: { reducedMotion: "no-preference" },
		name: "story-held-by-key",
		play: async ({ open, page, shot, site }) => {
			await open(`/news/${site.media.news.five}`);
			await loaded(page);
			const focused = front(page).locator(".un-lb-trigger:focus");
			await front(page).locator(".un-lb-trigger").focus();
			await page.keyboard.press("ArrowRight");
			await focused.waitFor();
			// A slide stays 5 seconds. This one waits while the keyboard is on it.
			await page.waitForTimeout(6500);
			if (!(await focused.count())) {
				throw new Error("the gallery moves on and takes the focus away");
			}
			await page.keyboard.press("ArrowLeft");
			await focused.waitFor();
			await shot("25-held-by-key");
		},
	},
	{
		name: "back-keeps-the-place",
		play: async ({ open, page, shot, site, view }) => {
			if (view.width >= 500) {
				return;
			}
			const place = () =>
				page.evaluate(() => {
					let box = document.getElementById("replies");
					while (box && box.scrollTop === 0) {
						box = box.parentElement;
					}
					return Math.round(box?.scrollTop ?? 0);
				});
			await open(`/news/${site.media.news.five}#replies`);
			await loaded(page);
			await page.waitForTimeout(1000);
			const atReplies = await place();
			await front(page).locator(".un-lb-trigger").scrollIntoViewIfNeeded();
			const before = await place();
			if (atReplies - before < 50) {
				throw new Error(`no way back to tell: ${atReplies}, ${before}`);
			}
			await front(page).locator(".un-lb-trigger").click();
			await viewer(page).waitFor();
			await page.goBack();
			await viewer(page).waitFor({ state: "hidden" });
			await page.waitForTimeout(500);
			const after = await place();
			if (Math.abs(after - before) > 5) {
				throw new Error(`Back moved the page from ${before} to ${after}`);
			}
			await shot("26-back-keeps-the-place");
		},
	},
	{
		name: "arrives-at-the-replies",
		play: async ({ open, page, shot, site, view }) => {
			if (view.width >= 500) {
				return;
			}
			const top = () =>
				page.evaluate(() =>
					Math.round(
						document.getElementById("replies").getBoundingClientRect().top
					)
				);
			// Something above the replies that loads late. Chromium keeps the place
			// by itself on a page that is scrolled, not on one still at its top.
			const loadLate = () =>
				page.evaluate(() => {
					document.body.style.overflowAnchor = "none";
					for (const box of document.querySelectorAll("body *")) {
						box.style.overflowAnchor = "none";
					}
					const late = document.createElement("div");
					late.style.height = "900px";
					document.getElementById("replies").before(late);
				});
			await open("/news");
			await page
				.locator(`a[href="/news/${site.media.news.five}#replies"]`)
				.first()
				.click();
			await page.locator("#replies-title").waitFor();
			await loadLate();
			await page.waitForTimeout(500);
			const arrived = await top();
			if (arrived < 0 || arrived > view.height / 2) {
				throw new Error(`the replies are at ${arrived}, not on the screen`);
			}
			await shot("27-arrives-at-the-replies");
			// From the first move of the reader on, the page stays where they are.
			await page.keyboard.press("Shift");
			await front(page).locator(".un-lb-trigger").scrollIntoViewIfNeeded();
			const before = await top();
			await loadLate();
			await page.waitForTimeout(500);
			const after = await top();
			if (Math.abs(after - before - 900) > 5) {
				throw new Error(`the page moved by itself: ${before}, then ${after}`);
			}
		},
	},
	{
		context: { reducedMotion: "no-preference" },
		name: "story-video",
		play: async ({ open, page, shot, site }) => {
			await open(`/news/${site.media.news.mixed}`);
			if (!plays(page)) {
				await shot("7-still-of-the-video");
				return;
			}
			await until(page, playing, "the video does not play muted by itself");
			await shot("7-video");
			await page.evaluate(() => {
				const last = document.querySelector("main").lastElementChild;
				document.scrollingElement.scrollTo(0, 99_999);
				last?.scrollIntoView({ block: "end" });
			});
			await page.waitForTimeout(600);
			const away = await gallery(page).evaluate(
				(one) => one.getBoundingClientRect().bottom < 0
			);
			if (away) {
				await until(page, stopped, "the video plays on while off screen");
			}
			await gallery(page).scrollIntoViewIfNeeded();
			await page.getByRole("button", { name: "Show video 2" }).click();
			await until(page, stopped, "the video plays on behind the next one");
			await page.locator("iframe").waitFor();
			await shot("8-youtube");
			await page.getByRole("button", { name: "Show picture 3" }).click();
			await page.waitForTimeout(500);
			if (await page.locator("iframe").count()) {
				throw new Error("the YouTube player stays when its slide is gone");
			}
			await shot("9-picture-after-videos");
		},
	},
	{
		name: "story-odd-still",
		play: async ({ open, page, shot, site }) => {
			if (!plays(page)) {
				return;
			}
			// The still is there long before the video, and much taller.
			await page.route(video.url, async (route) => {
				await new Promise((done) => setTimeout(done, 1500));
				await route.fallback();
			});
			await page.addInitScript(() => {
				window.boxHeights = [];
				const look = () => {
					const height = document
						.querySelector("[data-slot='carousel-item'] video")
						?.closest("[data-slot='carousel-item']").offsetHeight;
					if (height && !window.boxHeights.includes(height)) {
						window.boxHeights.push(height);
					}
					const row = document.querySelector(
						"[data-slot='carousel-content'] > div"
					);
					if (row?.style.height === "0px") {
						window.rowShut = true;
					}
					requestAnimationFrame(look);
				};
				requestAnimationFrame(look);
			});
			await open(`/news/${site.media.news["odd-still"]}`);
			await front(page).locator("video").waitFor();
			await page.waitForTimeout(700);
			await shot("28-odd-still");
			await until(
				page,
				() => document.querySelector("[role=region] video")?.readyState > 0,
				"the video with a tall still does not load"
			);
			await page.waitForTimeout(700);
			const heights = await page.evaluate(() => window.boxHeights);
			if (heights.length !== 1) {
				throw new Error(`the video changes its height: ${heights}`);
			}
			if (await page.evaluate(() => window.rowShut)) {
				throw new Error("the gallery shuts its row while the page arrives");
			}
			await shot("29-odd-still-gone");
		},
	},
	{
		name: "story-still-video",
		play: async ({ open, page, shot, site }) => {
			await open(`/news/${site.media.news.mixed}`);
			await page.waitForTimeout(1000);
			if (!plays(page)) {
				return;
			}
			await until(page, stopped, "a video plays with less motion asked for");
			await shot("10-video-less-motion");
		},
	},
	{
		name: "story-counts",
		play: async ({ open, page, shot, site }) => {
			await open(`/news/${site.media.news["twenty-four"]}`);
			await page.getByText("1 of 24").waitFor();
			await page.getByRole("button", { name: "Show the next one" }).click();
			await page.getByText("2 of 24").waitFor();
			await loaded(page);
			await shot("11-twenty-four");
			await open(`/news/${site.media.news.one}`);
			await loaded(page);
			await shot("12-one");
			await open(`/news/${site.media.news.none}`);
			await shot("13-none");
			await open(`/news/${site.media.news.broken}`);
			await page.waitForTimeout(1500);
			await shot("14-all-broken");
			if (await gallery(page).count()) {
				throw new Error("an empty gallery stays when no picture loads");
			}
		},
	},
	{
		context: { reducedMotion: "no-preference" },
		name: "entries",
		play: async ({ open, page, shot, site }) => {
			await open(`/tools/${site.media.tool.mixed}`);
			if (plays(page)) {
				await until(page, playing, "the video of a tool does not play");
			}
			await shot("15-tool");
			await open(`/skills/${site.media.skill.five}`);
			await loaded(page);
			await shot("16-skill");
			await open(`/mcp/${site.media.mcp.two}`);
			await loaded(page);
			await shot("17-mcp");
			await open(`/tools/${site.media.tool.broken}`);
			await page.waitForTimeout(1500);
			await shot("18-tool-all-broken");
			await open(`/tools/${site.media.tool.none}`);
			await shot("19-tool-none");
		},
	},
	{
		name: "over-the-list",
		play: async ({ open, page, shot, site }) => {
			await open("/publishers/harbour-tools");
			await page
				.locator(`a[href='/tools/${site.media.tool.five}']`)
				.first()
				.click();
			await page.waitForURL(/\/tools\/gallery-tool-five/);
			await gallery(page).waitFor();
			await loaded(page);
			await shot("20-opened-from-the-maker");
			await front(page).locator(".un-lb-trigger").click();
			await viewer(page).waitFor();
			await shot("21-viewer-on-top");
			await page.keyboard.press("Escape");
			await viewer(page).waitFor({ state: "hidden" });
			// Only the viewer: the tool stays open over the list.
			await page.waitForTimeout(500);
			await gallery(page).waitFor();
			await page.goBack();
			await page.waitForURL(/\/publishers\/harbour-tools/);
		},
	},
	{
		as: "ada",
		context: { reducedMotion: "no-preference" },
		name: "feeds",
		play: async ({ open, page, shot }) => {
			await open("/news");
			await page.getByText("A story with media: broken").first().waitFor();
			await page.waitForTimeout(1500);
			await shot("22-news", { fullPage: true });
			await open("/");
			await page.waitForTimeout(1500);
			await shot("23-home", { fullPage: true });
			await open("/tools");
			await shot("24-tools");
		},
	},
];
