// Photos in posts (#232): add them by the button, by paste and by dropping,
// describe and order them, open them full screen, and change them later. The
// storage is made up (feature-photos.outside.mjs).

import {
	editorOf,
	openDock,
	REPLY,
	row,
	said,
	send,
	write,
} from "./feature-dock.steps.mjs";
import { BUCKET, keep, PHOTOS, storage } from "./feature-photos.outside.mjs";
import { picture } from "./outside.picture.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export const switches = {
	R2_ACCESS_KEY_ID: "made-up",
	R2_ACCOUNT_ID: "made-up",
	R2_BUCKET: BUCKET,
	R2_PUBLIC_URL: PHOTOS,
	R2_SECRET_ACCESS_KEY: "made-up",
};

const COLORS = [
	[90, 140, 220],
	[210, 110, 90],
	[90, 170, 120],
	[180, 140, 60],
];
const SIZES = [
	[1200, 800],
	[700, 1300],
	[1600, 500],
	[900, 900],
];
const file = (nr, name = `screen-${nr + 1}.png`) => ({
	buffer: picture(...SIZES[nr], COLORS[nr]),
	mimeType: "image/png",
	name,
});
const LONG_ALT =
	"A terminal with the log reader open, where the third step of the agent is marked because the tool it called gave nothing back";

/** Posts of Bo with one to four photos, and one whose photo is gone. */
export function prepare() {
	const photos = SIZES.map(([width, height], nr) => {
		keep(`posts/bo-${nr}.png`, picture(width, height, COLORS[nr]));
		return {
			alt: nr === 1 ? LONG_ALT : "",
			height,
			id: String(nr).padStart(24, "c"),
			url: `${PHOTOS}/posts/bo-${nr}.png`,
			width,
		};
	});
	const gone = { ...photos[0], url: `${PHOTOS}/posts/gone.png` };
	const lists = {
		four: photos,
		gone: [gone],
		"gone-two": [gone, photos[1], photos[2]],
		one: [photos[0]],
		tall: [photos[1]],
		two: photos.slice(0, 2),
		wide: [photos[2]],
	};
	return mongoJson(`
		const bo = db.communityposts.findOne({ authorHandle: "bo-harbour" });
		const made = {};
		Object.entries(${JSON.stringify(lists)}).forEach(([name, attachments], at) => {
			const _id = new ObjectId();
			const when = new Date(Date.now() - (at + 1) * 60000);
			db.communityposts.insertOne({
				attachments, authorHandle: bo.authorHandle, authorId: bo.authorId,
				authorName: bo.authorName, body: "Photos of the reader: " + name,
				createdAt: when, deletedAt: null, likedBy: [], ownerPublic: true,
				replyCount: 0, replyToId: null, rootId: null, status: "published",
				tags: [], target: null, type: "build-update", uniqueViewCount: 0,
				updatedAt: when, viewCount: 0, _id,
			});
			made[name] = String(_id);
		});
		JSON.stringify(made)`);
}

const strip = (scope) =>
	scope.getByRole("list", { name: "Photos in this post" });
const pick = (scope, files) =>
	scope.locator("input[type=file]").first().setInputFiles(files);
const thumb = (scope, nr) =>
	strip(scope).getByRole("button", { name: new RegExp(`^Photo ${nr}:`) });
const viewer = (page) => page.locator(".un-lb-content");

/**
 * Behind the site's service worker, WebKit asks the real network for the
 * made-up originals, so the scenes that show them go without it.
 */
const NO_WORKER = { serviceWorkers: "block" };

/** Waits until the viewer has the originals, not only the small ones. */
const originals = (page) =>
	page.waitForFunction(() => {
		const all = [...document.querySelectorAll(".un-lb-content img")];
		return (
			all.length > 0 && all.every((one) => one.complete && one.naturalWidth > 0)
		);
	});

/** Waits until no photo is on its way any more. */
const uploaded = async (scope, count) => {
	await strip(scope)
		.getByRole("listitem")
		.nth(count - 1)
		.waitFor();
	await scope.getByText("Uploading photos").waitFor({ state: "detached" });
};

/** Gives the page a file the way a paste or a drop does. */
const hand = (target, type, { buffer, mimeType, name }) =>
	target.evaluate(
		(element, { base64, kind, mime, called }) => {
			const bytes = Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));
			const data = new DataTransfer();
			data.items.add(new File([bytes], called, { type: mime }));
			const how = { bubbles: true, cancelable: true };
			if (kind === "paste") {
				element.dispatchEvent(
					new ClipboardEvent("paste", { ...how, clipboardData: data })
				);
				return;
			}
			for (const step of ["dragenter", "dragover", "drop"]) {
				element.dispatchEvent(
					new DragEvent(step, { ...how, dataTransfer: data })
				);
			}
		},
		{
			base64: buffer.toString("base64"),
			called: name,
			kind: type,
			mime: mimeType,
		}
	);

const loaded = (page, count) =>
	page.waitForFunction(
		(least) =>
			[...document.querySelectorAll("article img, main img")].filter(
				(one) =>
					/photos\.updatenight/.test(decodeURIComponent(one.currentSrc)) &&
					one.complete &&
					one.naturalWidth > 0
			).length >= least,
		count
	);

const newest = (words) =>
	mongoJson(`JSON.stringify(String(db.communityposts.findOne(
		{ body: ${JSON.stringify(words)} }, { _id: 1 }, { sort: { createdAt: -1 } })._id))`);

/** Waits until the photo taken out of a post opens nowhere any more. */
const hidden = async (page, postId) => {
	const { key, url } = mongoJson(`JSON.stringify(db.post_uploads.findOne(
		{ hiddenAt: { $ne: null }, postId: ${JSON.stringify(postId)} }))`);
	if (storage.files.has(key)) {
		throw new Error("the photo is still at its public address");
	}
	const copy = `/_next/image?${new URLSearchParams({ q: "75", url, w: "640" })}`;
	const address = new URL(copy, page.url()).href;
	// The website looks for the photo again after 15 seconds.
	for (let tries = 0; tries < 15; tries += 1) {
		if ((await page.request.get(address)).status() === 404) {
			return;
		}
		await page.waitForTimeout(2000);
	}
	throw new Error("a smaller copy of the photo is still shown");
};

const close = async (page, view) => {
	if (view.width < 500) {
		await page.goBack();
	} else {
		await page.keyboard.press("Escape");
	}
	await viewer(page).waitFor({ state: "hidden" });
};

export const scenes = [
	{
		as: "ada",
		context: NO_WORKER,
		name: "write",
		play: async ({ open, page, shot, stamp, view }) => {
			const words = `Three pictures of the reader, ${stamp}`;
			await open("/");
			const dock = await write(page, words);
			await dock.getByRole("button", { name: "Add photos" }).waitFor();
			await pick(dock, [file(0), file(1)]);
			await uploaded(dock, 2);
			await shot("1-two-added");
			await hand(editorOf(dock), "paste", file(2, "image.png"));
			await uploaded(dock, 3);
			await thumb(dock, 2).click();
			await shot("2-describe-empty");
			await page.keyboard.type(LONG_ALT);
			await shot("3-describe-long");
			await dock.getByRole("button", { name: "Move photo 2 left" }).click();
			await dock.getByRole("button", { name: "Move photo 1 right" }).waitFor();
			await dock.getByRole("button", { exact: true, name: "Done" }).click();
			await shot("4-ordered");
			await send(dock);
			await said(page, "Posted");
			await page.getByText(words).first().waitFor();
			await loaded(page, 3);
			await shot("5-on-the-feed");
			await open(`/posts/${newest(words)}`);
			await loaded(page, 3);
			await shot("6-own-page", { fullPage: true });
			await page
				.getByRole("button", { name: /terminal with the log/ })
				.first()
				.click();
			await viewer(page).getByText("1 of 3").waitFor();
			await originals(page);
			await shot("7-full-screen");
			await page.keyboard.press("ArrowRight");
			await viewer(page).getByText("2 of 3").waitFor();
			await close(page, view);
			if (!page.url().includes("/posts/")) {
				throw new Error(`closing the photo left the post: ${page.url()}`);
			}
		},
	},
	{
		as: "ada",
		context: NO_WORKER,
		// Safari does not give a pressed button the focus, and the choices under
		// the text only show while something in the composer has it (#345).
		name: "pressed-slowly",
		play: async ({ open, page, shot, stamp }) => {
			await open("/");
			const dock = await write(page, `By hand, ${stamp}`);
			const button = dock.getByRole("button", { name: "Add photos" });
			const asked = page.waitForEvent("filechooser");
			await button.click({ delay: 900 });
			const chooser = await asked;
			await chooser.setFiles([file(0)]);
			await uploaded(dock, 1);
			await button.waitFor();
			await page.keyboard.type(" and still writing");
			await editorOf(dock)
				.filter({ hasText: `By hand, ${stamp} and still writing` })
				.waitFor();
			await shot("pressed-slowly");
			await editorOf(dock).click();
			await page.keyboard.press("ControlOrMeta+a");
			await page.keyboard.press("Delete");
			await dock.getByRole("button", { name: "Remove photo 1" }).click();
			await strip(dock).waitFor({ state: "detached" });
		},
	},
	{
		as: "ada",
		context: NO_WORKER,
		name: "drop-and-draft",
		play: async ({ open, page, shot, stamp }) => {
			await open("/");
			const dock = await write(page, `Dropped, ${stamp}`);
			await hand(editorOf(dock), "drop", file(3));
			await uploaded(dock, 1);
			await dock.getByRole("button", { name: "Remove photo 1" }).click();
			await strip(dock).waitFor({ state: "detached" });
			await pick(dock, [file(0)]);
			await uploaded(dock, 1);
			await page.reload({ waitUntil: "load" });
			const again = await openDock(page);
			await uploaded(again, 1);
			await shot("draft-after-reload");
			await editorOf(again).click();
			await page.keyboard.press("ControlOrMeta+a");
			await page.keyboard.press("Delete");
			await again.getByRole("button", { name: "Remove photo 1" }).click();
		},
	},
	{
		as: "ada",
		expected: ["attachments answered"],
		name: "refused",
		play: async ({ open, page, shot, stamp }) => {
			await open("/");
			const dock = await write(page, `Too much, ${stamp}`);
			await pick(dock, [
				{
					buffer: Buffer.from("%PDF"),
					mimeType: "application/pdf",
					name: "a-report-with-quite-a-long-name-about-the-reader-2026.pdf",
				},
			]);
			await dock.getByText("is not a JPEG").waitFor();
			await shot("1-not-a-photo");
			await pick(dock, [
				{ ...file(0, "huge.png"), buffer: Buffer.alloc(8_400_000, 1) },
			]);
			await dock.getByText("is over 8 MB").waitFor();
			await pick(
				dock,
				[0, 1, 2, 3, 0].map((nr) => file(nr))
			);
			await uploaded(dock, 4);
			await dock.getByText("up to 4 photos").waitFor();
			await shot("2-five-chosen");
			await dock.getByRole("button", { name: "Remove photo 4" }).click();
			storage.down = true;
			try {
				await pick(dock, [file(3, "the-one-that-does-not-go-up.png")]);
				await dock.getByText(/did not upload|not available/).waitFor();
				await shot("3-upload-failed");
			} finally {
				storage.down = false;
			}
			// Nothing can be posted while a photo is missing from it.
			if (
				await dock
					.getByRole("button", { exact: true, name: "Post" })
					.isEnabled()
			) {
				throw new Error("a post with a failed photo can be sent");
			}
		},
	},
	{
		as: "bo",
		context: NO_WORKER,
		name: "change-later",
		play: async ({ open, page, shot, site, stamp }) => {
			const words = `Before the change, ${stamp}`;
			const { id, post } = await site.people.bo.call(
				"POST",
				"/community/feed",
				{
					body: words,
					tags: [],
					type: "build-update",
				}
			);
			const at = `/posts/${id ?? post.id}`;
			await open(at);
			const edit = async () => {
				await page
					.getByRole("button", { name: /^More for .* post$/ })
					.first()
					.click();
				await row(page, "Edit post").first().click();
				const box = page.getByRole("dialog").filter({ hasText: "Edit post" });
				await editorOf(box).waitFor();
				return box;
			};
			let box = await edit();
			await shot("1-edit");
			await pick(box, [file(0), file(3)]);
			await uploaded(box, 2);
			await shot("2-photos-added");
			await box.getByRole("button", { exact: true, name: "Save" }).click();
			await said(page, "Post updated");
			await loaded(page, 2);
			await shot("3-saved");
			// A change in the first minutes leaves no earlier version to read.
			mongo(`db.communityposts.updateOne({ _id: ObjectId("${at.split("/").at(-1)}") },
				{ $set: { createdAt: new Date(Date.now() - 3600000) } })`);
			await open(at);
			await loaded(page, 2);
			box = await edit();
			await box.getByRole("button", { name: "Remove photo 1" }).click();
			await thumb(box, 1).click();
			await page.keyboard.type("The reader, square");
			await shot("4-one-left");
			await page.keyboard.press("Escape");
			await page.keyboard.press("Escape");
			await box.getByText("Discard your changes?").waitFor();
			await shot("5-discard");
			await box.getByRole("button", { name: "Keep editing" }).click();
			await box.getByRole("button", { exact: true, name: "Save" }).click();
			await said(page, "Post updated");
			await open(at);
			await loaded(page, 1);
			await shot("6-one-photo");
			await hidden(page, at.split("/").at(-1));
			await open(`${at}?history=${at.split("/").at(-1)}`);
			await page.getByText("Not public any more").first().waitFor();
			await shot("7-history");
		},
	},
	{
		as: "ada",
		name: "reply",
		play: async ({ open, page, shot, site, stamp }) => {
			await open(`/posts/${site.photos.two}`);
			const dock = await write(page, `Mine looks like this, ${stamp}`, REPLY);
			await pick(dock, [file(2)]);
			await uploaded(dock, 1);
			await shot("1-writing");
			await send(dock, "Reply");
			await said(page, "Reply posted");
			await loaded(page, 3);
			await shot("2-sent", { fullPage: true });
			mongo("db.communityposts.deleteMany({ body: /^Mine looks like this/ })");
		},
	},
	{
		context: NO_WORKER,
		name: "see",
		play: async ({ open, page, shot, site, view }) => {
			for (const name of [
				"one",
				"two",
				"four",
				"tall",
				"wide",
				"gone",
				"gone-two",
			]) {
				await open(`/posts/${site.photos[name]}`);
				await loaded(
					page,
					{ four: 4, gone: 0, "gone-two": 2, two: 2 }[name] ?? 1
				);
				if (name.startsWith("gone")) {
					// A photo that is not there any more leaves the post.
					await page
						.locator("img[alt^='Photo 1 of']")
						.waitFor({ state: "detached" });
				}
				await shot(name);
			}
			await open(`/posts/${site.photos.four}`);
			await page.locator(".un-lb-trigger").nth(1).click();
			await viewer(page).getByText("2 of 4").waitFor();
			await originals(page);
			await shot("four-full-screen");
			await viewer(page)
				.getByRole("button", { name: "Zoom in" })
				.click()
				.catch(() => null);
			await shot("four-zoomed");
			await viewer(page)
				.getByRole("button", { name: "Zoom out" })
				.click()
				.catch(() => null);
			// A phone has no row of small pictures, only the swipe and the keys.
			if (view.width >= 768) {
				await viewer(page).getByLabel("Show 3 of 4").click();
			} else {
				await page.keyboard.press("ArrowRight");
			}
			await viewer(page).getByText("3 of 4").waitFor();
			await close(page, view);
			await open(`/posts/${site.photos.tall}`);
			await page.locator(".un-lb-trigger").first().click();
			await viewer(page).waitFor();
			await originals(page);
			await shot("tall-full-screen");
			await viewer(page)
				.getByRole("button", { exact: true, name: "Close" })
				.click();
			await viewer(page).waitFor({ state: "hidden" });
			// On a phone the viewer takes its own Back step off first.
			await page.waitForTimeout(500);
			// The profile lists the newest posts, and the other scenes post too.
			mongo(
				`db.communityposts.updateOne({ _id: ObjectId("${site.photos.one}") }, { $set: { createdAt: new Date() } })`
			);
			await open("/people/bo-harbour");
			await page.getByRole("tab", { name: /^Posts/ }).click();
			await page
				.getByText("Photos of the reader: one")
				.filter({ visible: true })
				.first()
				.scrollIntoViewIfNeeded();
			await shot("on-the-profile");
		},
	},
];
