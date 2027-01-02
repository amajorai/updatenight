// Reactions (#693) and the emoji picker (#692): a tap of the heart likes, a
// hold opens the reactions, the author's switch, and one picker beside every
// text. Each thing again after a reload.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { editorOf, openDock, said, send } from "./feature-dock.steps.mjs";
import { write as startTalk } from "./feature-messages.people.mjs";
import {
	adder,
	assertSoon,
	CLAP,
	chip,
	chipIs,
	choose,
	FIRE,
	heart,
	hold,
	insideWindow,
	likesAre,
	pickEmoji,
	picker,
	postOf,
	react,
	scrollFrom,
	search,
	tray,
	write,
} from "./feature-reactions.steps.mjs";

const newId = () => randomUUID().replaceAll("-", "").slice(0, 24);
const LONG = "A line that makes the page long enough to scroll.\n\n".repeat(30);
const inTray = (page, name) =>
	tray(page).getByRole("button", { exact: true, name });
const gone = (part) => part.waitFor({ state: "detached" });
const FOUND = "fire";
/** Open pages ask for the counts every 15 seconds. */
const NEXT_COUNTS_MS = 30_000;

const fieldSays = (field, words) =>
	assertSoon(async () => assert.equal(await field.inputValue(), words));

export const scenes = [
	{
		as: "ada",
		name: "hold",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { ada, bo, cy } = site.people;
			const touch = view.width < 640;
			const id = await write(bo, `Which one do you use? ${stamp}`, {
				allowReactions: true,
				type: "discussion",
			});
			await react(cy, id, FIRE);
			await react(bo, id, FIRE);
			await open(`/posts/${id}`);
			const post = postOf(page, id);
			await chipIs(post, FIRE, 2, false);
			await likesAre(post, 0, false);
			await shot("hold-1-chips");

			// A tap likes at once, and only counts hearts.
			await heart(post).click();
			await likesAre(post, 1, true);
			await chipIs(post, FIRE, 2, false);
			await heart(post).click();
			await likesAre(post, 0, false);

			// A hold opens the tray, and letting go likes nothing.
			await hold(page, heart(post), touch);
			await tray(page).waitFor();
			await page.waitForTimeout(400);
			assert.ok(await tray(page).isVisible(), "letting go closed the tray");
			await likesAre(post, 0, false);
			await insideWindow(page, tray(page));
			await shot("hold-2-tray");
			await inTray(page, `React with ${CLAP}`).click();
			await gone(tray(page));
			await chipIs(post, CLAP, 1, true);
			await likesAre(post, 0, false);

			// The heart of the tray is the like itself.
			await hold(page, heart(post), touch);
			await inTray(page, "Like").click();
			await likesAre(post, 1, true);

			// A chip adds one's own and takes it back.
			await chip(post, FIRE).click();
			await chipIs(post, FIRE, 3, true);
			await chip(post, CLAP).click();
			await chipIs(post, CLAP, 0);
			await shot("hold-3-picked");

			await page.reload();
			await chipIs(post, FIRE, 3, true);
			await chipIs(post, CLAP, 0);
			await likesAre(post, 1, true);

			await post.getByRole("button", { name: "See who reacted" }).click();
			await page.getByRole("link", { name: /@cy/ }).last().waitFor();
			await shot("hold-4-who-reacted");
			await page.keyboard.press("Escape");

			// Another person sees the same count, without a mark of their own.
			const seen = await cy.call("GET", `/community/posts/${id}/reactions`);
			assert.equal(seen?.reactions?.[0]?.count, 3);
			assert.ok(ada);
		},
	},
	{
		as: "ada",
		name: "from-others",
		play: async ({ open, page, shot, site, stamp }) => {
			const { bo, cy } = site.people;
			const id = await write(bo, `Who is still up? ${stamp}`, {
				allowReactions: true,
			});
			await react(bo, id, FIRE);
			await react(cy, id, FIRE);
			const firstCounts = page.waitForResponse(/\/live-counts\?/);
			await open(`/posts/${id}`);
			await firstCounts;
			const post = postOf(page, id);
			await chipIs(post, FIRE, 2, false);

			// What others do meanwhile arrives by itself, without a reload.
			await react(cy, id, FIRE, false);
			await react(cy, id, CLAP);
			await chip(post, CLAP).waitFor({ timeout: NEXT_COUNTS_MS });
			await chipIs(post, CLAP, 1, false);
			await chipIs(post, FIRE, 1, false);
			await shot("from-others-1-arrived");

			// The viewer's own goes on top of it.
			await chip(post, CLAP).click();
			await chipIs(post, CLAP, 2, true);
		},
	},
	{
		as: "ada",
		name: "every-emoji",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const id = await write(site.people.bo, `Say it in a sign. ${stamp}`, {
				allowReactions: true,
			});
			await open(`/posts/${id}`);
			const post = postOf(page, id);
			await adder(post).click();
			await inTray(page, "More emoji").click();
			await gone(tray(page));
			await picker(page)
				.getByText("Smileys", { exact: false })
				.first()
				.waitFor();
			await insideWindow(page, picker(page));
			await shot("every-emoji-1-picker");
			await search(page).fill("rocket");
			await shot("every-emoji-2-search");
			await picker(page)
				.getByRole("button", { exact: true, name: "rocket" })
				.click();
			await gone(picker(page));
			await chipIs(post, "🚀", 1, true);

			// The heart of the picker is the like, not one more chip.
			await adder(post).click();
			await inTray(page, "More emoji").click();
			await search(page).fill("red heart");
			await picker(page)
				.getByRole("button", { exact: true, name: "red heart" })
				.click();
			await likesAre(post, 1, true);

			// The skin tone and the last used ones are remembered.
			await adder(post).click();
			await inTray(page, "More emoji").click();
			await picker(page).getByRole("button", { name: "Skin tone" }).click();
			await shot("every-emoji-3-skin-tones");
			await picker(page)
				.getByRole("button", { exact: true, name: "Medium" })
				.click();
			await search(page).fill("waving hand");
			// A reload must not meet the closing drawer or the request on its way.
			const kept = page.waitForResponse(/\/reactions$/);
			await picker(page)
				.getByRole("button", { exact: true, name: "waving hand" })
				.click();
			await chipIs(post, "👋🏽", 1, true);
			await gone(picker(page));
			await kept;
			await page.reload();
			await chipIs(post, "👋🏽", 1, true);
			await adder(post).click();
			await inTray(page, "More emoji").click();
			const recent = picker(page).getByRole("region", {
				name: "Recently used",
			});
			await recent.getByRole("button", { name: "waving hand" }).waitFor();
			await recent.getByRole("button", { name: "rocket" }).waitFor();
			await search(page).fill("qwxzvbn");
			await picker(page)
				.getByText(/^No emoji for/)
				.waitFor();
			await shot("every-emoji-4-nothing-found");
			if (view.width < 640) {
				await page.goBack();
				await gone(picker(page));
				assert.ok(page.url().endsWith(`/posts/${id}`), "Back left the post");
			}
		},
	},
	{
		as: "ada",
		name: "keyboard",
		play: async ({ open, page, shot, site, stamp }) => {
			const id = await write(site.people.bo, `No mouse today. ${stamp}`, {
				allowReactions: true,
			});
			await open(`/posts/${id}`);
			const post = postOf(page, id);
			await adder(post).focus();
			await page.keyboard.press("Enter");
			await tray(page).waitFor();
			await assertSoon(async () => {
				const label = await page.evaluate(() =>
					document.activeElement?.getAttribute("aria-label")
				);
				assert.equal(label, "Like");
			});
			await page.keyboard.press("ArrowRight");
			await page.keyboard.press("ArrowRight");
			await shot("keyboard-1-second-reaction");
			// A second press while the tray closes does not take it back.
			await page.evaluate(() => {
				const picked = document.activeElement;
				picked.click();
				requestAnimationFrame(() => picked.click());
			});
			// The way back goes to the button that opened it.
			const isBack = () =>
				assertSoon(async () => {
					const label = await page.evaluate(() =>
						document.activeElement?.getAttribute("aria-label")
					);
					assert.equal(label, "Add reaction");
				});
			await gone(tray(page));
			await isBack();
			await chipIs(post, FIRE, 1, true);
			await page.keyboard.press("Enter");
			await tray(page).waitFor();
			await page.keyboard.press("Escape");
			await gone(tray(page));
			await isBack();
			// The heart itself still likes by keyboard.
			await heart(post).focus();
			await page.keyboard.press("Enter");
			await likesAre(post, 1, true);
		},
	},
	{
		as: "ada",
		name: "scroll-and-off",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { bo } = site.people;
			const touch = view.width < 640;
			const id = await write(bo, `${LONG}The end. ${stamp}`, {
				allowReactions: true,
			});
			await open(`/posts/${id}`);
			const post = postOf(page, id);
			if (touch) {
				await scrollFrom(page, heart(post));
				await page.waitForTimeout(600);
				assert.equal(await tray(page).count(), 0, "a scroll opened the tray");
				await likesAre(post, 0, false);
			}
			// Without the author's yes a hold is only a press of the heart.
			const plain = await write(bo, `Hearts only. ${stamp}`);
			await open(`/posts/${plain}`);
			const other = postOf(page, plain);
			assert.equal(await adder(other).count(), 0);
			await hold(page, heart(other), touch);
			await page.waitForTimeout(400);
			assert.equal(await tray(page).count(), 0, "the switch is off");
			await shot("scroll-and-off-1-reactions-off");
		},
	},
	{
		as: "ada",
		name: "authors-switch",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const id = await write(ada, `My own post. ${stamp}`);
			await open(`/posts/${id}`);
			const post = postOf(page, id);
			assert.equal(await adder(post).count(), 0);
			await choose(page, post, "Allow reactions");
			await said(page, "Reactions are on");
			await adder(post).waitFor();
			const reply = await write(bo, "A reply to it.", { replyToId: id });
			await react(bo, id, FIRE);
			await react(bo, reply, CLAP);
			await page.reload();
			await chipIs(post, FIRE, 1, false);
			await chipIs(postOf(page, reply), CLAP, 1, false);
			await shot("authors-switch-1-on");
			// Off hides them everywhere, replies too, and on brings them back.
			await choose(page, post, "Turn off reactions");
			await said(page, "Reactions are off");
			await chipIs(post, FIRE, 0);
			await chipIs(postOf(page, reply), CLAP, 0);
			await page.reload();
			await chipIs(post, FIRE, 0);
			await choose(page, post, "Allow reactions");
			await chipIs(post, FIRE, 1, false);
			await page.reload();
			await chipIs(postOf(page, reply), CLAP, 1, false);
		},
	},
	{
		as: "ada",
		name: "composer",
		play: async ({ open, page, shot, stamp }) => {
			await open("/");
			const dock = await openDock(page);
			const editor = editorOf(dock);
			await editor.click();
			await editor.pressSequentially("Hot news");
			for (const _letter of "news") {
				await page.keyboard.press("ArrowLeft");
			}
			await dock
				.getByRole("button", { exact: true, name: "Add emoji" })
				.click();
			await search(page).waitFor();
			await shot("composer-1-picker");
			await search(page).fill("fire");
			await picker(page)
				.getByRole("button", { exact: true, name: FOUND })
				.click();
			await gone(picker(page));
			await editor.filter({ hasText: `Hot ${FIRE}news` }).waitFor();
			// The cursor is right after it.
			await page.keyboard.type(" big ");
			await editor.filter({ hasText: `Hot ${FIRE} big news` }).waitFor();
			await page.keyboard.press("End");
			await page.keyboard.type(`, ${stamp}`);
			const allow = dock.getByRole("switch", { name: "Allow reactions" });
			assert.equal(await allow.getAttribute("aria-checked"), "false");
			await allow.click();
			assert.equal(await allow.getAttribute("aria-checked"), "true");
			await shot("composer-2-allowed");
			await send(dock);
			const post = page
				.locator("article")
				.filter({ hasText: `big news, ${stamp}` })
				.first();
			await post.waitFor();
			await adder(post).waitFor();
			await adder(post).click();
			await inTray(page, `React with ${FIRE}`).click();
			await chipIs(post, FIRE, 1, true);
			await shot("composer-3-in-the-feed");
		},
	},
	{
		as: "ada",
		name: "article",
		play: async ({ open, page, shot, site, stamp }) => {
			await open("/articles/new");
			await page.getByLabel("Title", { exact: true }).fill(`Signs, ${stamp}`);
			const text = page.getByLabel("Text of the article");
			await text.fill("Hot news");
			await text.evaluate((field) => field.setSelectionRange(4, 4));
			await pickEmoji(page, page, "fire", FOUND);
			await fieldSays(text, `Hot ${FIRE}news`);
			await assertSoon(async () => {
				const at = await text.evaluate((field) => field.selectionStart);
				assert.equal(at, 4 + FIRE.length);
			});
			const allow = page.getByRole("switch", { name: "Allow reactions" });
			assert.equal(await allow.getAttribute("aria-checked"), "true");
			// It can be reached: nothing of the page lies over it.
			await allow.click({ trial: true });
			await shot("article-1-editor");
			await page.getByRole("button", { exact: true, name: "Publish" }).click();
			await page.waitForURL(/\/articles\/[a-f\d]{24}$/);
			await adder(page).waitFor();
			await shot("article-2-published");

			// One that says no from the start.
			const quiet = newId();
			const { bo } = site.people;
			await bo.call("POST", `/community/articles/${quiet}/publish`, {
				allowReactions: false,
				cover: null,
				markdown: "Only hearts, please.",
				title: `Quiet, ${stamp}`,
			});
			await open(`/articles/${quiet}`);
			await heart(page).waitFor();
			assert.equal(await adder(page).count(), 0);
		},
	},
	{
		as: "ada",
		name: "message",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const talk = await startTalk(bo, ada, `Hello Ada, ${stamp}`);
			await ada.call("POST", `/messages/conversations/${talk}/messages`, {
				body: "Hello Bo.",
				clientId: randomUUID(),
			});
			await open(`/messages/${talk}`);
			const field = page.getByRole("textbox", { name: /^Message / });
			await field.fill("Hot news");
			await field.evaluate((box) => box.setSelectionRange(4, 4));
			await pickEmoji(page, page, "fire", FOUND);
			await fieldSays(field, `Hot ${FIRE}news`);
			await page.keyboard.type("!");
			await fieldSays(field, `Hot ${FIRE}!news`);
			await shot("message-1-written");
			await page.getByRole("button", { exact: true, name: "Send" }).click();
			await page
				.getByRole("log")
				.getByText(`Hot ${FIRE}!news`)
				.last()
				.waitFor();
		},
	},
	{
		name: "visitor",
		play: async ({ open, page, shot, site, stamp }) => {
			const { bo, cy } = site.people;
			const id = await write(bo, `For everybody. ${stamp}`, {
				allowReactions: true,
			});
			await react(cy, id, FIRE);
			await open(`/posts/${id}`);
			const post = postOf(page, id);
			await chipIs(post, FIRE, 1, false);
			await shot("visitor-1-visitor");
			await chip(post, FIRE).click();
			await page.waitForURL(/\/signup\?redirect=/);
			assert.ok(
				decodeURIComponent(page.url()).includes(id),
				"signing in does not lead back to the post"
			);
		},
	},
];
