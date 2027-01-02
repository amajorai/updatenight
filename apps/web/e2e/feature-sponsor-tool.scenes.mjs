// The tool a sponsor's place shows (#472): an admin links it where a paid
// place has none yet, and the sponsor who opens the setup link again finds
// the details of the last time. Made-up sponsors only, nothing is paid.

import { mongo, mongoJson } from "./real-site.stack.mjs";

const VIEWS = ["1440-light", "1440-dark", "390-light", "390-dark"];
const KINDS = { "Fjord Notes": "tool", "Fjord Skill": "skill" };
const companyOf = (view) => `Fjord ${view.name}`;

function must(holds, message) {
	if (!holds) {
		throw new Error(message);
	}
}

/** A paid place without a tool for each view, and two entries to pick from. */
export function prepare() {
	mongo(`
		const now = new Date();
		db.entries.insertMany(Object.entries(${JSON.stringify(KINDS)}).map(([name, kind]) => ({
			categories: ["productivity"], createdAt: now, description: "Made up.",
			homepageUrl: "https://example.com/" + kind, kind, name, pricing: "free",
			publishedAt: now, sharedAt: now, slug: "fjord-" + kind,
			source: { kind: "manual" }, status: "published", tagline: "Made up " + kind,
			tags: [], updatedAt: now, viewCount: 0,
		})));
		db.sponsorships.insertMany(${JSON.stringify(VIEWS)}.map((view) => ({
			companyName: "Fjord " + view, createdAt: now,
			endsAt: new Date(now.getTime() + 30 * 86400000), kind: "tool",
			onboardToken: "fjord-" + view, slot: "starter", startsAt: now,
			status: "active", updatedAt: now, websiteUrl: "https://example.com",
		})));
	`);
}

const placeOf = (view) =>
	mongoJson(`(() => {
		const place = db.sponsorships.findOne({ onboardToken: "fjord-${view.name}" });
		const entry = place.entryId && db.entries.findOne({ _id: place.entryId });
		return JSON.stringify({
			logoUrl: place.logoUrl ?? null,
			sponsored: Boolean(entry?.sponsored),
			tool: entry?.name ?? null,
		});
	})()`);

export const scenes = [
	{
		as: "root",
		name: "admin-links-a-tool",
		play: async ({ open, page, shot, view }) => {
			await open("/admin/sponsorships");
			const grid = page.getByRole("grid", { name: "Sponsorships" });
			const row = grid.getByRole("row").filter({ hasText: companyOf(view) });
			await row.getByText("No tool yet", { exact: true }).waitFor();
			await shot("1-no-tool-yet");

			await row.getByText(companyOf(view)).click({ button: "right" });
			await page.getByText("Link tool", { exact: true }).click();
			const dialog = page.getByRole("dialog", {
				name: `Tool of ${companyOf(view)}`,
			});
			await dialog.getByRole("combobox", { name: "Tool" }).fill("Fjord");
			await page.getByRole("option", { name: "Fjord Notes" }).waitFor();
			must(
				(await page.getByRole("option", { name: "Fjord Skill" }).count()) === 0,
				"an entry of another kind is offered"
			);
			await shot("2-pick");
			await page.getByRole("option", { name: "Fjord Notes" }).click();
			await dialog.getByRole("button", { name: "Link tool" }).click();
			await dialog.waitFor({ state: "hidden" });
			await row.getByText("Fjord Notes", { exact: true }).waitFor();
			await shot("3-linked");
			const { sponsored, tool } = placeOf(view);
			must(tool === "Fjord Notes", `the place shows ${tool}`);
			must(sponsored, "the tool is not marked as sponsored");
		},
	},
	{
		name: "the-form-knows-the-sponsor",
		play: async ({ open, page, shot, view }) => {
			const address = `/sponsorships/onboard?token=fjord-${view.name}`;
			const field = (name) => page.getByRole("textbox", { name });
			await open(address);
			await field("Company Name").waitFor();
			must(
				(await field("Company Name").inputValue()) === companyOf(view),
				"the company has to be typed again"
			);
			await page.getByRole("combobox").fill("Fjord");
			await page.getByRole("option", { name: "Fjord Notes" }).click();
			await field("Logo URL").fill("https://example.com/logo.png");
			await field("Ad Copy").fill("Notes that find you");
			await page.getByRole("button", { name: "Submit" }).click();
			await page.getByText("Thanks, we have your details").waitFor();

			await open(address);
			await field("Ad Copy").waitFor();
			must(
				(await field("Ad Copy").inputValue()) === "Notes that find you" &&
					(await page.getByRole("combobox").inputValue()) === "Fjord Notes",
				"the second visit does not show what was saved"
			);
			await shot("4-second-visit");
			await field("Logo URL").fill("");
			await page.getByRole("button", { name: "Submit" }).click();
			await page.getByText("Thanks, we have your details").waitFor();
			must(placeOf(view).logoUrl === null, "an emptied detail stays");
		},
	},
];
