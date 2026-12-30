// The picture jobs of the directory (#171): GitHub's repository card gives way
// to a real picture, a component without a picture gets a photo of its demo, and
// an empty library is filled. Nobody sees these jobs on the site: an operator
// starts them. So every scene starts them for real, against the test database,
// and shows the pages before, after, and after the undo.

import assert from "node:assert/strict";
import {
	CHOSEN,
	COMPONENTS,
	CRON_SECRET,
	changesOf,
	chooseByHand,
	componentsOf,
	EMPTY,
	FILLED,
	job,
	KIT,
	OLDER,
	OWNER,
	picturesOf,
	reset,
	TOOLS,
} from "./feature-covers.data.mjs";
import { COVE } from "./feature-covers.outside.mjs";
import { BUCKET, PHOTOS, storage } from "./feature-photos.outside.mjs";

export const switches = {
	CRON_SECRET,
	R2_ACCESS_KEY_ID: "made-up",
	R2_ACCOUNT_ID: "made-up",
	R2_BUCKET: BUCKET,
	R2_PUBLIC_URL: PHOTOS,
	R2_SECRET_ACCESS_KEY: "made-up",
};

const [LAMP, DUNE, HARBOUR, TIDE, REEF] = TOOLS;
const [WAVE, TABLE, NOTE] = COMPONENTS;
const TOOL_LIST = "/directory?type=tools&q=coverlight";
/**
 * Behind the site's service worker, WebKit asks the real network for the
 * made-up pictures, so these scenes go without it.
 */
const NO_WORKER = { serviceWorkers: "block" };
const exactly = (text) => new RegExp(`^\\s*${text}\\s*$`);

/** Takes a stored picture away, as if the bucket had lost it. */
function lose(url) {
	assert.ok(url.startsWith(`${PHOTOS}/`), `${url} is not a stored picture`);
	assert.ok(storage.files.delete(url.slice(PHOTOS.length + 1)), `no ${url}`);
}

/** Back to the top. The page scrolls in a box of its own, not in the window. */
const toTop = (page) =>
	page
		.locator("main h1")
		.first()
		.evaluate((title) => title.scrollIntoView({ block: "center" }));

/** Runs in the page: what a tool's card shows as its picture. */
function cardShows({ name, owner, slug, want }) {
	const link = document.querySelector(`main a[href="/tools/${slug}"]`);
	const card = link?.closest("article, li, .group\\/card");
	if (!card) {
		return false;
	}
	// Only the tile of a repository has the blurred colours of the avatar.
	const tile = card.querySelector('img[class*="blur-3xl"]');
	const pictures = [...card.querySelectorAll("img")]
		.filter((image) => image !== tile && image.naturalWidth > 0)
		.map((image) => decodeURIComponent(image.currentSrc));
	// Whatever the picture is, the small logo stays the owner's avatar.
	if (!pictures.some((src) => src.includes(`github.com/${owner}.png`))) {
		return false;
	}
	if (want === "repository") {
		return Boolean(tile);
	}
	if (want === "name") {
		const said = card.textContent.split(name).length - 1;
		return (
			!(tile || pictures.some((src) => src.includes("/covers/"))) && said > 1
		);
	}
	return !tile && pictures.some((src) => src.includes(want));
}

async function expectCards(page, wanted) {
	for (const [{ name, slug }, want] of wanted) {
		const link = page.locator(`main a[href="/tools/${slug}"]`).first();
		await link.scrollIntoViewIfNeeded();
		await page
			.waitForFunction(cardShows, { name, owner: OWNER, slug, want })
			.catch(() =>
				assert.fail(`the card of ${name} does not show ${want} and its logo`)
			);
	}
	await toTop(page);
}

/** Waits for a picture on the page that has loaded, by its address. */
const expectPicture = (page, src) =>
	page
		.waitForFunction(
			(part) =>
				[...document.querySelectorAll("main img")].some(
					(image) =>
						image.naturalWidth > 0 &&
						decodeURIComponent(image.currentSrc).includes(part)
				),
			src
		)
		.catch(() => assert.fail(`the page does not show ${src}`));

/** The low banner of a tool's page that names its repository. */
const banner = (page, { slug }) =>
	page
		.locator("main .rounded-3xl")
		.filter({ has: page.locator('img[class*="blur-3xl"]') })
		.filter({ hasText: `${OWNER}/${slug.replace("coverlight", "cover")}` })
		.first();

/** The tile that says a component's name because there is no picture. */
const nameTile = (page, name) =>
	page.locator("main div.bg-frame").filter({ hasText: exactly(name) });

async function expectPhoto(page, name) {
	const words = `${name} component preview`;
	const photo = page.locator(`main img[alt="${words}"]`).first();
	await photo.scrollIntoViewIfNeeded();
	await page
		.waitForFunction(
			(alt) =>
				[...document.images].some(
					(image) => image.alt === alt && image.naturalWidth > 0
				),
			words
		)
		.catch(() => assert.fail(`no picture of ${name}`));
}

async function covers({ open, page, shot }) {
	reset();
	const before = picturesOf(TOOLS);
	await open(TOOL_LIST);
	const untouched = TOOLS.map((row) => [row, "repository"]);
	await expectCards(page, untouched);
	await shot("tools-1-cards-before", { fullPage: true });
	await open(`/tools/${HARBOUR.slug}`);
	await banner(page, HARBOUR).waitFor();
	await shot("tools-2-page-before");

	// Nobody but the operator starts it, and a mistyped trial must not write.
	assert.equal((await job("cover-cards?limit=5", "wrong")).answered, 401);
	assert.equal((await job("cover-cards?dryRun=yes")).answered, 400);
	assert.equal((await job("cover-cards?limit=0")).answered, 400);
	const trial = await job("cover-cards?dryRun=1&limit=5");
	assert.equal(trial.dryRun, true);
	assert.equal(trial.taken, 5);
	assert.equal(trial.replaced, 0);
	assert.deepEqual(picturesOf(TOOLS), before);
	assert.equal(changesOf(TOOLS), 0);

	// Two only: Lamp gets a picture, Dune's website is out of order.
	const first = await job("cover-cards?limit=2");
	assert.deepEqual(
		[first.taken, first.replaced, first.kept, first.errors],
		[2, 1, 1, 0]
	);
	const [lamp, ...others] = picturesOf(TOOLS);
	assert.deepEqual(others, before.slice(1));
	assert.equal(lamp.coverSource, "og");
	assert.ok(lamp.ogImage.startsWith(`${PHOTOS}/covers/tool/${LAMP.slug}-`));
	await open(TOOL_LIST);
	await expectCards(page, [[LAMP, lamp.ogImage], ...untouched.slice(1)]);
	// On a phone the changed card is below the others.
	await page
		.locator(`main a[href="/tools/${LAMP.slug}"]`)
		.first()
		.evaluate((link) => link.scrollIntoView({ block: "center" }));
	await shot("tools-3-cards-after-two", { fullPage: true });

	// The next run goes on with the ones nobody looked at yet.
	const second = await job("cover-cards?limit=3");
	assert.deepEqual(
		[second.taken, second.replaced, second.kept, second.errors],
		[3, 3, 0, 0]
	);
	const [, dune, harbour, tide, reef] = picturesOf(TOOLS);
	assert.deepEqual(dune, before[1]);
	assert.equal(harbour.coverSource, "screenshot");
	assert.deepEqual(tide.screenshots, [tide.ogImage, OLDER]);
	assert.equal(reef.coverSource, "og");
	// One picture is gone from the storage before anybody saw it, and one
	// entry gets another picture by hand.
	lose(tide.ogImage);
	chooseByHand(REEF);

	await open(TOOL_LIST);
	await expectCards(page, [
		[LAMP, lamp.ogImage],
		[DUNE, "repository"],
		[HARBOUR, harbour.ogImage],
		[TIDE, "name"],
		[REEF, CHOSEN],
	]);
	await shot("tools-4-cards-after", { fullPage: true });
	await open(`/tools/${HARBOUR.slug}`);
	await expectPicture(page, harbour.ogImage);
	assert.equal(await banner(page, HARBOUR).count(), 0);
	await shot("tools-5-page-after");
	await page.reload({ waitUntil: "load" });
	await expectPicture(page, harbour.ogImage);
	await open(`/tools/${TIDE.slug}`);
	await expectPicture(page, OLDER);
	await shot("tools-6-page-with-a-lost-picture");

	const back = await job("cover-cards/undo?dryRun=1");
	assert.deepEqual([back.written, back.restored], [4, 0]);
	assert.deepEqual(picturesOf([LAMP]), [lamp]);
	const undone = await job("cover-cards/undo");
	assert.deepEqual([undone.taken, undone.restored, undone.kept], [4, 3, 1]);
	const after = picturesOf(TOOLS);
	assert.deepEqual(after.slice(0, 4), before.slice(0, 4));
	assert.equal(after[4].ogImage, CHOSEN);
	assert.equal((await job("cover-cards/undo")).written, 0);

	await open(TOOL_LIST);
	await expectCards(page, [...untouched.slice(0, 4), [REEF, CHOSEN]]);
	await shot("tools-7-cards-after-undo", { fullPage: true });
	await open(`/tools/${HARBOUR.slug}`);
	await banner(page, HARBOUR).waitFor();
	await shot("tools-8-page-after-undo");
}

async function previews({ open, page, shot }) {
	reset();
	const before = picturesOf(COMPONENTS);
	const kit = `/libraries/${KIT.slug}`;
	const wave = `${kit}/${WAVE.componentSlug}`;
	await open(kit);
	for (const { name } of COMPONENTS) {
		await nameTile(page, name).first().waitFor();
	}
	await shot("components-1-library-before", { fullPage: true });
	await open(wave);
	await nameTile(page, WAVE.name).first().waitFor();
	await shot("components-2-component-before");

	const trial = await job("component-previews?dryRun=1&limit=3");
	assert.deepEqual([trial.taken, trial.captured], [3, 0]);
	assert.deepEqual(picturesOf(COMPONENTS), before);
	const first = await job("component-previews?limit=1");
	assert.deepEqual([first.taken, first.captured], [1, 1]);
	assert.deepEqual(picturesOf([TABLE, NOTE]), before.slice(1));
	const second = await job("component-previews?limit=2");
	assert.deepEqual(
		[second.taken, second.captured, second.noDemo, second.errors],
		[2, 1, 1, 0]
	);
	const [photo, table, note] = picturesOf(COMPONENTS);
	assert.equal(photo.componentPreview.background, "#ffffff");
	assert.ok(photo.componentPreview.url.includes("/component-captures/"));
	assert.notEqual(table.componentPreview.url, photo.componentPreview.url);
	assert.deepEqual(note, before[2]);

	await open(wave);
	await expectPhoto(page, WAVE.name);
	await shot("components-3-component-after");
	await page.reload({ waitUntil: "load" });
	await expectPhoto(page, WAVE.name);
	await open(kit);
	await expectPhoto(page, WAVE.name);
	await expectPhoto(page, TABLE.name);
	await nameTile(page, NOTE.name).first().waitFor();
	await toTop(page);
	await shot("components-4-library-after", { fullPage: true });

	// The photo is gone from the storage: the name again, no broken picture.
	lose(photo.componentPreview.url);
	await open(wave);
	await nameTile(page, WAVE.name).first().waitFor();
	await shot("components-5-component-with-a-lost-photo");
	await open(kit);
	await expectPhoto(page, TABLE.name);
	await nameTile(page, WAVE.name).first().waitFor();
	await toTop(page);
	await shot("components-6-library-with-a-lost-photo", { fullPage: true });

	const undone = await job("component-previews/undo");
	assert.deepEqual([undone.restored, undone.kept], [2, 0]);
	assert.deepEqual(picturesOf(COMPONENTS), before);
	await open(kit);
	for (const { name } of COMPONENTS) {
		await nameTile(page, name).first().waitFor();
	}
	await shot("components-7-library-after-undo", { fullPage: true });
}

async function libraries({ open, page, shot }) {
	reset();
	const parts = `/libraries/${FILLED.slug}`;
	const nothingYet = page.getByText("No components in this library yet");
	const cards = page.locator(`main a[href^="${parts}/"]`);
	await open(parts);
	await nothingYet.waitFor();
	await shot("libraries-1-empty", { fullPage: true });

	const trial = await job("component-libraries?dryRun=1&limit=2");
	assert.deepEqual([trial.taken, trial.published], [2, 0]);
	assert.deepEqual(componentsOf(FILLED), []);
	// One only: the second library waits for the next run, which finds nothing.
	const first = await job("component-libraries?limit=1");
	assert.deepEqual(
		[first.taken, first.filled, first.published, first.errors],
		[1, 1, COVE.length, 0]
	);
	const second = await job("component-libraries?limit=1");
	assert.deepEqual(
		[second.taken, second.filled, second.notFound, second.errors],
		[1, 0, 1, 0]
	);
	assert.deepEqual(
		componentsOf(FILLED),
		COVE.map(({ name, title }) => ({
			componentSlug: name,
			name: title,
			status: "published",
		}))
	);
	assert.deepEqual(componentsOf(EMPTY), []);

	await open(parts);
	await cards.first().waitFor();
	assert.equal(await nothingYet.count(), 0);
	const addresses = await cards.evaluateAll((links) =>
		links.map((link) => link.getAttribute("href"))
	);
	assert.equal(new Set(addresses).size, COVE.length, addresses.join(" "));
	for (const { gone, plain, title } of COVE) {
		if (gone || plain) {
			await nameTile(page, title).first().waitFor();
		} else {
			await expectPhoto(page, title);
		}
	}
	await toTop(page);
	await shot("libraries-2-filled", { fullPage: true });
	await open(`${parts}/${COVE[0].name}`);
	await expectPhoto(page, COVE[0].title);
	await page.getByText(COVE[0].description).first().waitFor();
	await shot("libraries-3-new-component", { fullPage: true });
	await open(`/libraries/${EMPTY.slug}`);
	await nothingYet.waitFor();
	await shot("libraries-4-nothing-found", { fullPage: true });
}

export const scenes = [
	{ context: NO_WORKER, name: "covers", play: covers },
	{ context: NO_WORKER, name: "previews", play: previews },
	{ context: NO_WORKER, name: "libraries", play: libraries },
];
