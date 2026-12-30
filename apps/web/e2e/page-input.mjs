// Input that a plain key press cannot make: a paste of given words, and a
// word written with an input method (IME), as Chinese is typed.

const WEBKIT = process.env.WEB_E2E_BROWSER === "webkit";

/** A paste of plain words, as the browser hands it to the editor. */
export function pasteWords(editor, words) {
	return editor.evaluate((box, text) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData("text/plain", text);
		box.dispatchEvent(
			new ClipboardEvent("paste", {
				bubbles: true,
				cancelable: true,
				clipboardData,
			})
		);
	}, words);
}

/** Writes a word with an input method: a few guesses, then the real word. */
export async function compose(page, editor, guesses, word) {
	if (WEBKIT) {
		// Playwright cannot drive an input method here, so its events are sent.
		await editor.evaluate((box, all) => {
			const tell = (type, data) =>
				box.dispatchEvent(
					new CompositionEvent(type, { bubbles: true, cancelable: true, data })
				);
			tell("compositionstart", "");
			for (const guess of all) {
				tell("compositionupdate", guess);
			}
			box.dispatchEvent(
				new KeyboardEvent("keydown", {
					bubbles: true,
					cancelable: true,
					isComposing: true,
					key: "Enter",
					keyCode: 229,
				})
			);
			tell("compositionend", "");
		}, guesses);
		await page.keyboard.insertText(word);
		return;
	}
	const session = await page.context().newCDPSession(page);
	for (const text of guesses) {
		await session.send("Input.imeSetComposition", {
			selectionEnd: text.length,
			selectionStart: text.length,
			text,
		});
		await page.waitForTimeout(40);
	}
	// Enter while the word is not done belongs to the input method.
	await session.send("Input.dispatchKeyEvent", {
		key: "Process",
		type: "rawKeyDown",
		windowsVirtualKeyCode: 229,
	});
	await session.send("Input.insertText", { text: word });
	await session.detach();
}
