// The Verified badge of a project (#153): its owner proves the domain of the
// website with a file, and takes the proof away again.

import { DOMAIN, website } from "./feature-domain.outside.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export async function prepare({ people }) {
	const make = async (title, demoUrl) => {
		const made = await people.ada.call("POST", "/community/projects", {
			category: "Developer tools",
			demoUrl,
			description: `${title} reads long logs and says what went wrong.`,
			tagline: "Says what went wrong in long logs",
			tags: ["agents"],
			title,
			type: "tool",
		});
		return made?.project?.id ?? made?.id;
	};
	return {
		own: await make("Lantern Site", `https://${DOMAIN}`),
		shared: await make("Lantern Repo", "https://github.com/example/lantern"),
	};
}

const row = `db.domainverifications.findOne({ domain: ${JSON.stringify(DOMAIN)} })`;

export const scenes = [
	{
		as: "ada",
		name: "own-domain",
		play: async ({ open, page, shot, site }) => {
			website.token = "";
			mongo(`db.domainverifications.deleteMany({ domain: "${DOMAIN}" })`);
			await open(`/projects/${site.domain.own}`);
			await shot("1-project");
			await page.getByTestId("project-domain-open").click();
			const sheet = page.getByRole("dialog", { name: "Verify your domain" });
			await sheet.getByRole("button", { name: "Get my code" }).click();
			await sheet.getByRole("button", { name: /check/i }).first().waitFor();
			await shot("2-code");
			await sheet.getByRole("button", { name: /check/i }).first().click();
			await page.getByText(`No proof found on ${DOMAIN} yet`).waitFor();
			await shot("3-no-proof");
			website.token = mongoJson(`JSON.stringify(${row}.token)`);
			// The wait between two checks.
			mongo(
				"db.domainverifications.updateMany({}, { $unset: { lastCheckedAt: 1 } })"
			);
			await sheet.getByRole("button", { name: /check/i }).first().click();
			await page.getByText(`${DOMAIN} is verified`).waitFor();
			await shot("4-verified");
			await page.keyboard.press("Escape");
			await sheet.waitFor({ state: "hidden" });
			await shot("5-badge");
			await page.getByRole("button", { name: "Manage domain" }).click();
			await sheet
				.getByRole("button", { name: /remove/i })
				.first()
				.click();
			await shot("6-remove");
			await page.getByRole("button", { name: "Remove domain" }).click();
			await sheet.getByRole("button", { name: "Get my code" }).waitFor();
			await shot("7-removed");
		},
	},
	{
		as: "ada",
		name: "shared-domain",
		play: async ({ open, page, shot, site }) => {
			await open(`/projects/${site.domain.shared}?sheet=domain`);
			await page.getByText("Many people share github.com").waitFor();
			await shot("shared");
		},
	},
	{
		as: "bo",
		name: "someone-else",
		play: async ({ open, page, site }) => {
			await open(`/projects/${site.domain.own}`);
			if (await page.getByTestId("project-domain-open").count()) {
				throw new Error("somebody else can manage the domain");
			}
		},
	},
];
