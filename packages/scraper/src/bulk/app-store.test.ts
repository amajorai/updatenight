import { describe, expect, test } from "bun:test";
import {
	isOwnListing,
	parseAppleLookup,
	parsePlayPage,
	readListing,
	sameProduct,
	storeLink,
	storeLinksOf,
} from "./app-store.ts";

const PLAY_PICTURE = "https://play-lh.googleusercontent.com/abc_DEF-1";

function page(html: string) {
	return { html, url: "https://acme.dev/" };
}

describe("store addresses", () => {
	test("App Store and Google Play addresses name their app", () => {
		expect(
			storeLink("https://apps.apple.com/us/app/acme/id1234567890?l=en")
		).toEqual({ store: "app-store", id: "1234567890", own: false });
		expect(
			storeLink(
				"https://play.google.com/store/apps/details?id=dev.acme.app&hl=en"
			)
		).toEqual({ store: "google-play", id: "dev.acme.app", own: false });
	});

	test("every other address names none", () => {
		for (const value of [
			undefined,
			"",
			"javascript:alert(1)",
			"https://apps.apple.com/us/developer/acme/id12",
			"https://apps.apple.com.evil.example/app/id1234567890",
			"https://play.google.com/store/apps/details?id=../../etc",
			"https://play.google.com/store/apps/details?id=a%26x%3D1",
			"https://play.google.com/store/apps/dev?id=dev.acme.app",
			"file://apps.apple.com/app/id1234567890",
		]) {
			expect(storeLink(value)).toBeNull();
		}
	});
});

describe("the apps a website points at", () => {
	test("one link per store counts, the same app twice too", () => {
		const links = storeLinksOf(
			page(`<a class="x" href="https://apps.apple.com/us/app/acme/id1234567890">iPhone</a>
				<a href='https://apps.apple.com/de/app/acme/id1234567890'>iPad</a>
				<a href="https://play.google.com/store/apps/details?id=dev.acme.app&amp;hl=en">Android</a>`)
		);
		expect(links.map((link) => link.id)).toEqual([
			"1234567890",
			"dev.acme.app",
		]);
	});

	test("a page with several apps of one store names none of that store", () => {
		const links = storeLinksOf(
			page(`<a href="https://apps.apple.com/app/id1234567890">a</a>
				<a href="https://apps.apple.com/app/id1234567891">b</a>
				<a href="https://play.google.com/store/apps/details?id=dev.acme.app">c</a>`)
		);
		expect(links.map((link) => link.store)).toEqual(["google-play"]);
	});

	test("the smart banner tag wins and is the site's own word", () => {
		const links = storeLinksOf(
			page(`<meta name="apple-itunes-app" content="app-argument=x, app-id=5555555555">
				<a href="https://apps.apple.com/app/id1234567890">another app</a>`)
		);
		expect(links).toEqual([
			{ store: "app-store", id: "5555555555", own: true },
		]);
	});

	test("a page of open brackets is read quickly", () => {
		const started = performance.now();
		expect(storeLinksOf(page("<a ".repeat(300_000)))).toEqual([]);
		expect(performance.now() - started).toBeLessThan(2000);
	});
});

describe("Apple's lookup", () => {
	const app = {
		wrapperType: "software",
		trackName: "Acme: Notes",
		sellerUrl: "https://acme.dev/app",
		screenshotUrls: [
			"https://is1-ssl.mzstatic.com/image/thumb/P/v4/1_iPhone.jpg/320x480bb.jpg",
			"https://evil.example/image/320x480bb.jpg",
			"http://is1-ssl.mzstatic.com/image/320x480bb.jpg",
		],
		ipadScreenshotUrls: [
			"https://is1-ssl.mzstatic.com/image/thumb/P/v4/1_iPad.jpg/360x480bb.jpg",
		],
	};

	test("gives the name, the seller's site and large phone pictures", () => {
		expect(parseAppleLookup(JSON.stringify({ results: [app] }))).toEqual({
			store: "app-store",
			name: "Acme: Notes",
			site: "https://acme.dev/app",
			pictures: [
				"https://is1-ssl.mzstatic.com/image/thumb/P/v4/1_iPhone.jpg/1200x1200bb.jpg",
			],
		});
	});

	test("takes the iPad pictures of an app without phone pictures", () => {
		const listing = parseAppleLookup(
			JSON.stringify({ results: [{ ...app, screenshotUrls: [] }] })
		);
		expect(listing?.pictures).toEqual([
			"https://is1-ssl.mzstatic.com/image/thumb/P/v4/1_iPad.jpg/1200x1200bb.jpg",
		]);
	});

	test("no result, a song or no JSON is no listing", () => {
		expect(parseAppleLookup('{"resultCount":0,"results":[]}')).toBeNull();
		expect(
			parseAppleLookup(
				JSON.stringify({ results: [{ ...app, wrapperType: "track" }] })
			)
		).toBeNull();
		expect(parseAppleLookup("<html>")).toBeNull();
		expect(parseAppleLookup("null")).toBeNull();
	});
});

describe("the Google Play page", () => {
	const html = `<meta property="og:title" content="Acme - Apps on Google Play">
		<img src="https://play-lh.googleusercontent.com/icon=w240" alt="Icon image">
		<img src="${PLAY_PICTURE}=w526-h296" srcset="${PLAY_PICTURE}=w1052-h592 2x" alt="Screenshot 1 of 2">
		<img src="${PLAY_PICTURE}=w526-h296" alt="Screenshot image">
		<img src="https://evil.example/x=w526-h296" alt="Screenshot 2 of 2">`;

	test("gives the name and each screenshot once, large", () => {
		expect(parsePlayPage(page(html))).toEqual({
			store: "google-play",
			name: "Acme",
			pictures: [`${PLAY_PICTURE}=w1200-h1200`],
		});
	});

	test("another page is no listing", () => {
		expect(parsePlayPage(page("<title>Not Found</title>"))).toBeNull();
	});

	test("is asked for in English under a clean address", async () => {
		const asked: string[] = [];
		await readListing(
			{ store: "google-play", id: "dev.acme.app", own: false },
			{
				fetchHtml: (url) => {
					asked.push(url);
					return Promise.resolve({ html, url });
				},
				fetchJson: () => Promise.reject(new Error("not asked")),
			}
		);
		expect(asked).toEqual([
			"https://play.google.com/store/apps/details?id=dev.acme.app&hl=en&gl=US",
		]);
	});
});

describe("whose app it is", () => {
	const link = { store: "app-store", id: "1234567890", own: false } as const;
	const listing = {
		store: "app-store",
		name: "Other App",
		pictures: [],
	} as const;

	test("names agree by the part before the subtitle", () => {
		expect(sameProduct("acme-notes", "Acme Notes: Write & Share")).toBe(true);
		expect(sameProduct("acme-notes-1a2b3c", "Acme Notes")).toBe(true);
		expect(sameProduct("arc", "Arcade Games")).toBe(false);
		expect(sameProduct("acme-cli", "Acme")).toBe(false);
		expect(sameProduct("acme", "Slack")).toBe(false);
		expect(sameProduct("acme", "!!!")).toBe(false);
	});

	test("the seller's website, or the site's own banner, is enough", () => {
		const product = { slug: "acme", website: "https://www.acme.dev/" };
		const mine = { ...listing, pictures: [], site: "https://acme.dev/ios" };
		expect(isOwnListing(link, mine, product)).toBe(true);
		expect(
			isOwnListing(
				{ ...link, own: true },
				{ ...listing, pictures: [] },
				product
			)
		).toBe(true);
	});

	test("on a page inside a website only the name counts", () => {
		const website = "https://acme.dev/font";
		const app = { ...listing, pictures: [], site: "https://acme.dev" };
		const own = { ...link, own: true };
		expect(isOwnListing(own, app, { slug: "sans", website })).toBe(false);
		expect(
			isOwnListing(link, { ...app, name: "Sans" }, { slug: "sans", website })
		).toBe(true);
	});

	test("an app that a website only links to is not its app", () => {
		const product = { slug: "acme", website: "https://acme.dev/" };
		expect(isOwnListing(link, { ...listing, pictures: [] }, product)).toBe(
			false
		);
		expect(
			isOwnListing(
				link,
				{ ...listing, pictures: [], site: "https://notacme.dev" },
				product
			)
		).toBe(false);
		expect(
			isOwnListing(link, { ...listing, pictures: [] }, { slug: "acme" })
		).toBe(false);
	});
});
