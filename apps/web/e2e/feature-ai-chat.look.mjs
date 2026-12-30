// What the AI chat scenes look at: the panel, and which part of it shows.

export const panel = (page) =>
	page.getByRole("dialog", { exact: true, name: "Ask Update Night" });

/** Whether these words stand in the part of the chat that shows. */
export const inSight = (page, words) =>
	panel(page)
		.locator(".an-message-list")
		.evaluate((list, text) => {
			const one = [...list.querySelectorAll("*")].findLast((node) =>
				node.textContent.includes(text)
			);
			const { bottom, top } = one.getBoundingClientRect();
			const room = list.getBoundingClientRect();
			return top >= room.top - 1 && bottom <= room.bottom + 1;
		}, words);

/** Whether the whole last question stands in the part that shows. */
export const questionShows = (page) =>
	panel(page)
		.locator(".an-message-list")
		.evaluate((list) => {
			const one = [...list.querySelectorAll("[data-chat-question]")].at(-1);
			return (
				one.getBoundingClientRect().top >= list.getBoundingClientRect().top - 1
			);
		});

/** Selects the first long line of the page's own text. */
export const selectText = (page) =>
	page.evaluate(() => {
		const all = [...document.querySelectorAll("main p")];
		const text = all.find((one) => one.innerText.length > 50);
		getSelection().selectAllChildren(text);
		return text.innerText.slice(0, 15);
	});
