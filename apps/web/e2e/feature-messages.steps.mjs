// What the scenes of feature-messages.scenes.mjs do again and again.

export const OPEN = /\/messages\/[\da-f]{24}$/;
export const ELI = "Maximiliana Featherstonehaugh-Worthington";
export const LINES = [
	"Hi Dee, how do you read the logs?",
	"With a small model, line by line.",
	"And what does it miss?",
	"Things that are not there. It never says that a step is missing.",
	"Then I will check those by hand.",
];

export const onPhone = (page) => page.viewportSize().width < 640;
export const field = (page, name) =>
	page.getByRole("textbox", { exact: true, name: `Message ${name}` });
export const log = (page) => page.getByRole("log");
export const must = (yes, words) => {
	if (!yes) {
		throw new Error(words);
	}
};

/** The page is at `wanted`, and still there once it had time to move on. */
export async function at(page, wanted) {
	const right = (pathname) =>
		wanted instanceof RegExp ? wanted.test(pathname) : pathname === wanted;
	await page.waitForURL((url) => right(url.pathname));
	await page.waitForTimeout(600);
	const { pathname } = new URL(page.url());
	must(right(pathname), `went on to ${pathname}, not ${wanted}`);
}

/** A line of the open "..." menu, or of its sheet on a phone. */
export const menuLine = (page, line) =>
	page
		.locator("[role=menu], [role=dialog]")
		.getByText(line, { exact: true })
		.last();

/** Where the last message with these words is, from the top of the window. */
export async function topOf(page, words) {
	// Long enough for the page to have scrolled.
	await page.waitForTimeout(400);
	const message = log(page).getByText(words, { exact: true }).last();
	const box = await message.boundingBox();
	return box?.y ?? Number.NaN;
}

/**
 * The end of a message that was just sent, or has just come in, is on the
 * screen, above the field. A long one is taller than a phone.
 */
export async function inSight(page, words) {
	await page.waitForTimeout(400);
	const message = log(page).getByText(words, { exact: true }).last();
	const box = await message.boundingBox();
	const end = Math.round((box?.y ?? Number.NaN) + (box?.height ?? 0));
	const below = page.getByRole("textbox", { name: /^Message / });
	const { y: foot } = await below.boundingBox();
	must(
		end > 0 && end <= foot,
		`"${words}" ends at ${end}, the field starts at ${Math.round(foot)}`
	);
}

/** The round Ask button is not on top of this button at the foot. */
export async function clearOfAsk(page, name) {
	// Long enough for the Ask button to have moved up.
	await page.waitForTimeout(400);
	const ask = await page.locator(".un-agent-launcher").boundingBox();
	const button = page.getByRole("button", { exact: true, name }).last();
	const box = await button.boundingBox();
	must(ask && box, `no Ask button, or no "${name}"`);
	must(
		ask.x >= box.x + box.width ||
			box.x >= ask.x + ask.width ||
			ask.y >= box.y + box.height ||
			box.y >= ask.y + ask.height,
		`the Ask button covers "${name}"`
	);
}

/** Opens a "..." menu and picks a line of it. */
export async function pick(page, menu, line) {
	const button = page.getByRole("button", { exact: true, name: menu }).last();
	await button.click();
	await menuLine(page, line).click();
}

/** Answers the question that is open. */
export async function confirm(page, title, action) {
	const question = page.getByRole("alertdialog", { name: title });
	await question.getByRole("button", { exact: true, name: action }).click();
	await question.waitFor({ state: "hidden" });
}
