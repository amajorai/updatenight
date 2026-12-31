// The lists of the admin (#689): "Delete rows" and Ctrl + Delete ask first, a
// list that cannot save does not look as if it can, and the keyboard gets in
// and out of the grid.

import { mongo, mongoJson } from "./real-site.stack.mjs";

const VIEWS = ["1440-light", "1440-dark", "390-light", "390-dark"];
const nameOf = (view, nr) => `Quay ${view.name} ${nr}`;

function must(condition, words) {
	if (!condition) {
		throw new Error(words);
	}
}

/** Three publishers without entries for each view, on top of the list. */
export function prepare() {
	mongo(`
		const now = new Date();
		db.brands.insertMany(${JSON.stringify(VIEWS)}.flatMap((view) => [1, 2, 3].map((nr) => ({
			name: "Quay " + view + " " + nr, slug: "quay-" + view + "-" + nr,
			website: "https://example.com", description: "Made up.", verified: false,
			createdAt: now, updatedAt: now,
		}))));
	`);
}

const left = (view) =>
	mongoJson(
		`JSON.stringify(db.brands.find({ name: /^Quay ${view.name} / }).sort({ name: 1 }).toArray().map(({ name }) => name))`
	);

async function gridOf(page, name) {
	const grid = page.getByRole("grid", { exact: true, name });
	await grid.waitFor();
	return grid;
}

async function askToDelete(page, cell) {
	await cell.click({ button: "right" });
	await page.getByText("Delete rows", { exact: true }).click();
}

/** The question, with the words that say how many it is about. */
async function questionOf(page, title) {
	const question = page.getByRole("alertdialog");
	await question.getByText(title, { exact: true }).waitFor();
	return question;
}

async function cancel(page, question) {
	await question.getByRole("button", { exact: true, name: "Cancel" }).click();
	await question.waitFor({ state: "hidden" });
	must(
		(await page.getByText(/^Deleted |rows? deleted$/).count()) === 0,
		"it says that rows are deleted after Cancel"
	);
}

const inGrid = (page) =>
	page.evaluate(() => ({
		cell: Boolean(document.activeElement?.closest("[role='gridcell']")),
		grid: Boolean(document.activeElement?.closest("[role='grid']")),
	}));

export const scenes = [
	{
		as: "root",
		name: "publishers",
		play: async ({ open, page, shot, view }) => {
			await open("/admin/brands");
			const grid = await gridOf(page, "Publishers");
			const cell = (nr) => grid.getByText(nameOf(view, nr), { exact: true });

			await askToDelete(page, cell(1));
			const question = await questionOf(page, "Delete 1 publisher?");
			await shot("1-question");
			await cancel(page, question);
			await cell(1).waitFor();
			must(left(view).length === 3, "Cancel deleted a publisher");

			await cell(2).click();
			await page.keyboard.press("Control+Delete");
			await questionOf(page, "Delete 1 publisher?");
			await question
				.getByRole("button", { exact: true, name: "Delete" })
				.click();
			await cell(2).waitFor({ state: "hidden" });
			await page.getByText("Deleted 1 brand", { exact: true }).waitFor();
			await shot("2-deleted");
			must(
				left(view).join() === [nameOf(view, 1), nameOf(view, 3)].join(),
				`another publisher is gone: ${left(view)}`
			);
		},
	},
	{
		as: "root",
		name: "keyboard",
		play: async ({ open, page, shot, view }) => {
			await open("/admin/brands");
			const grid = await gridOf(page, "Publishers");
			await grid.getByText(nameOf(view, 3), { exact: true }).waitFor();
			await grid.focus();
			await page.keyboard.press("ArrowDown");
			await page.waitForFunction(() =>
				document.activeElement?.closest("[role='gridcell']")
			);
			await shot("3-first-cell");
			// Nothing in this list can be saved, so nothing opens to type in.
			await page.keyboard.press("ArrowRight");
			await page.keyboard.press("Enter");
			must(
				(await grid.getByRole("textbox").count()) === 0,
				"a cell that saves nothing can be typed in"
			);
			const columns = Number(await grid.getAttribute("aria-colcount"));
			let steps = 0;
			while ((await inGrid(page)).grid && steps <= columns) {
				await page.keyboard.press("Tab");
				steps += 1;
			}
			must(steps <= columns, "Tab does not leave the grid at the row's end");
			// Two frames later a slow move must not have pulled the focus back.
			await page.evaluate(
				() =>
					new Promise((done) => {
						requestAnimationFrame(() => requestAnimationFrame(done));
					})
			);
			must(!(await inGrid(page)).grid, "the grid pulls the focus back");
		},
	},
	{
		as: "root",
		name: "users",
		play: async ({ open, page, shot, site }) => {
			await open("/admin/users");
			const grid = await gridOf(page, "Users");
			const { email } = site.people.bo;
			const search = page.getByPlaceholder("Search by name or email…");
			await search.fill(email);
			await search.press("Enter");
			const cell = grid.getByText(email, { exact: true });
			await cell.waitFor();
			await askToDelete(page, cell);
			const question = await questionOf(page, "Delete 1 user?");
			await shot("4-user-question");
			await cancel(page, question);
			await cell.waitFor();
			must(
				mongo(`db.user.countDocuments({ email: "${email}" })`) === "1",
				"Cancel deleted a user"
			);

			await page.getByRole("button", { name: "Create user" }).click();
			const form = page.getByRole("dialog", { name: "Create user" });
			for (const label of ["Email", "Full name", "Password", "Role"]) {
				await form.getByLabel(label, { exact: true }).waitFor();
			}
			await shot("5-create-user");
		},
	},
];
