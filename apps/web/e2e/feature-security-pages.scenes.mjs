// A list of advisories that is longer than 50 pages (#626): every one can be
// read, and a page after the end is empty. Made-up advisories only.

import { mongo } from "./real-site.stack.mjs";

const PAGE_SIZE = 20;
const ROWS = 1050;
const PAGES = Math.ceil(ROWS / PAGE_SIZE);
/** No other scene has advisories of this kind. */
const KIND = "swift";

export function prepare() {
	// Older than those of the other security scenes, so these stay on top.
	mongo(`db.securityadvisories.insertMany(
		Array.from({ length: ${ROWS} }, (_, nr) => {
			const day = new Date(Date.now() - (400 + nr) * 86400000);
			return {
				createdAt: day, cveId: null, ecosystems: ["${KIND}"], entries: [],
				exploited: false, ghsaId: "GHSA-pagesaaa-" + String(10000 + nr),
				matchUrls: [], matchedAt: day, publishedAt: day,
				packages: [{ affected: "< 1.0.0", ecosystem: "${KIND}", fixed: "1.0.0", name: "made-up-" + nr }],
				references: [], score: 3.1, severity: "low", sourceRepo: null,
				summary: "A made-up advisory of the test site.",
				title: "Old made-up problem " + (nr + 1), updatedAt: day, withdrawnAt: null,
			};
		}))`);
}

function must(holds, message) {
	if (!holds) {
		throw new Error(message);
	}
}

/** The link also says where it goes, so its name only starts with the title. */
function shown(page, nr) {
	const name = new RegExp(`^Old made-up problem ${nr}\\b`);
	return page.getByRole("link", { name }).waitFor();
}

export const scenes = [
	{
		name: "past-page-50",
		play: async ({ open, page, shot, site, view }) => {
			const read = (nr) =>
				site.people.bo.call(
					"GET",
					`/security-advisories?ecosystem=${KIND}&page=${nr}`
				);
			for (const [nr, first] of [
				[50, 981],
				[51, 1001],
				[PAGES, 1041],
			]) {
				const answer = await read(nr);
				must(answer.page === nr, `page ${nr} says it is page ${answer.page}`);
				must(answer.total === ROWS, `page ${nr} counts ${answer.total}`);
				must(
					answer.items[0]?.title === `Old made-up problem ${first}`,
					`page ${nr} starts with ${answer.items[0]?.title}`
				);
			}
			const after = await read(PAGES + 1);
			must(after.items.length === 0, "the page after the last is not empty");
			// Once is enough for the walk through all of them.
			if (view.name === "1440-light") {
				const ids = new Set();
				for (let nr = 1; nr <= PAGES + 1; nr += 1) {
					const { items } = await read(nr);
					for (const { id } of items) {
						must(!ids.has(id), `${id} is on two pages`);
						ids.add(id);
					}
				}
				must(ids.size === ROWS, `${ids.size} of ${ROWS} could be read`);
			}
			await open(`/security?ecosystem=${KIND}&page=51`);
			await shown(page, 1001);
			await shot("1-page-51");
			await open(`/security?ecosystem=${KIND}&page=${PAGES}`);
			await shown(page, ROWS);
			await shot("2-last-page");
		},
	},
];
