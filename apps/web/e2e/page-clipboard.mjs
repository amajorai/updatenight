// The clipboard of a page in a scene: lets it copy, or refuses the way a
// browser does, and keeps what the page copied.

import { WEB } from "./real-site.stack.mjs";

/**
 * Call it before the first visit; returns the name of the browser. The page
 * then has `copies`, what it copied, and `copyRefused`, which a scene can
 * change while the page is open.
 */
export async function watchCopies({ context, page, refused = false }) {
	const engine = context.browser().browserType().name();
	if (engine === "chromium") {
		await context.grantPermissions(["clipboard-read", "clipboard-write"], {
			origin: WEB,
		});
	}
	await page.addInitScript(
		({ refuse, sure }) => {
			window.copies = [];
			window.copyRefused = refuse;
			// Only a safe address has a clipboard.
			if (!window.Clipboard) {
				return;
			}
			const write = window.Clipboard.prototype.writeText;
			window.Clipboard.prototype.writeText = async function (text) {
				if (window.copyRefused) {
					throw new DOMException("Write permission denied.", "NotAllowedError");
				}
				const copy = { text, worked: false };
				window.copies.push(copy);
				try {
					await write.call(this, text);
					copy.worked = true;
				} catch (error) {
					// WebKit has no right to give here, so its own answer does not count.
					if (sure) {
						throw error;
					}
				}
			};
		},
		{ refuse: refused, sure: engine === "chromium" }
	);
	return engine;
}
