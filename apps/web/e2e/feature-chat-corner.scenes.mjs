// The chat button stands in the corner of a wide screen (#715), and steps up
// only for a composer that would lie on it.

import assert from "node:assert/strict";
import {
	editorOf,
	FEED,
	openDock,
	REPLY,
	write,
} from "./feature-dock.steps.mjs";

const SETTLE_MS = 500;
const IPAD = { height: 1180, width: 820 };
const isPhone = (view) => view.width < 640;

/** How far the button is from the right and the bottom of the screen. */
async function corner(page) {
	await page.waitForTimeout(SETTLE_MS);
	return page.locator(".un-agent-launcher").evaluate((button) => {
		const box = button.getBoundingClientRect();
		const { clientHeight, clientWidth } = document.documentElement;
		return {
			bottom: Math.round(clientHeight - box.bottom),
			right: Math.round(clientWidth - box.right),
		};
	});
}

/** No part of the button lies on the surface of the composer. */
async function apart(page, dockId) {
	const [button, dock] = await Promise.all([
		page.locator(".un-agent-launcher").boundingBox(),
		page.locator(`${dockId} [data-dock-shell]`).boundingBox(),
	]);
	const beside =
		dock.x + dock.width <= button.x || button.x + button.width <= dock.x;
	const above = button.y + button.height <= dock.y;
	assert.ok(beside || above, "the button lies on the composer");
}

const CORNER = { bottom: 24, right: 24 };

export const scenes = [
	{
		as: "ada",
		name: "feed",
		play: async ({ open, page, shot, view }) => {
			await open("/");
			await page.locator(FEED).getByRole("button").first().waitFor();
			const rest = await corner(page);
			if (!isPhone(view)) {
				assert.deepEqual(rest, CORNER);
			}
			await apart(page, FEED);
			await shot("1-at-rest");
			const dock = await openDock(page);
			if (isPhone(view)) {
				await corner(page);
				await apart(page, FEED);
				await shot("2-open");
				return;
			}
			assert.deepEqual(await corner(page), CORNER);
			await editorOf(dock).click();
			for (let line = 0; line < 8; line++) {
				await page.keyboard.type(`Line ${line + 1}`);
				await page.keyboard.press("Enter");
				assert.deepEqual(await corner(page), CORNER);
			}
			await apart(page, FEED);
			await shot("2-eight-lines");
			// Smaller than the composer and the button need, and wide again.
			await page.setViewportSize({ height: 800, width: 700 });
			await corner(page);
			await apart(page, FEED);
			await page.setViewportSize({ height: 800, width: 1100 });
			assert.deepEqual(await corner(page), CORNER);
			await apart(page, FEED);
			await shot("3-1100-wide");
			await page.setViewportSize({ height: 1080, width: 1920 });
			assert.deepEqual(await corner(page), CORNER);
			await dock.getByRole("button", { name: "Cancel" }).click();
		},
	},
	{
		as: "ada",
		name: "thread",
		play: async ({ open, page, shot, site, view }) => {
			await open(`/posts/${site.post}`);
			await page.locator(REPLY).getByRole("button").first().waitFor();
			if (!isPhone(view)) {
				assert.deepEqual(await corner(page), CORNER);
			}
			await apart(page, REPLY);
			const dock = await write(page, "An answer", REPLY);
			if (!isPhone(view)) {
				assert.deepEqual(await corner(page), CORNER);
			}
			await apart(page, REPLY);
			await shot("thread");
			await dock.getByRole("button", { name: "Cancel" }).click();
		},
	},
	{
		as: "ada",
		name: "ipad",
		play: async ({ open, page, shot, view }) => {
			// The iPad is one size: once in light and once in dark is enough.
			if (isPhone(view)) {
				return;
			}
			await page.setViewportSize(IPAD);
			await open("/");
			const rest = await corner(page);
			await shot("ipad-1-at-rest");
			await openDock(page);
			assert.deepEqual(await corner(page), rest);
			await apart(page, FEED);
			await shot("ipad-2-open");
		},
	},
];
