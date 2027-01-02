// The digest signup in the text of a story, tool, skill and MCP page (#724):
// one signup on the page, never two, its own name in the signup counts, and
// nothing for a member who gets the digest already.

import assert from "node:assert/strict";
import {
	cardShot,
	checkOneRow,
	footerOf,
} from "./feature-digest-card.steps.mjs";
import { switches as newsletter } from "./feature-newsletter.scenes.mjs";
import { forget, signInAs } from "./feature-newsletter-confirm.steps.mjs";
import { mongoJson } from "./real-site.stack.mjs";

export const switches = newsletter;

const TERMS = "By joining, you agree to our";
const JOIN = "Get the digest";

export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const rita = new Person("Rita Reach", "reach-rita");
	await rita.join();
	return { rita };
}

const blockOf = (page) => page.locator("[data-digest-block]");

function placesOf({ catalog: { entries }, news }) {
	return [
		["story", `/news/${news}`, "news-story"],
		["tool", `/tools/${entries.tool.slug}`, "entry-page"],
		["skill", `/skills/${entries.skill.slug}`, "entry-page"],
		["mcp", `/mcp/${entries.mcp.slug}`, "entry-page"],
	];
}

const sourceOf = (email) =>
	mongoJson(
		`JSON.stringify(db.newslettersubscribers.findOne({ email: "${email}" }, { _id: 0, sourceDetail: 1 }))`
	)?.sourceDetail;

export const scenes = [
	{
		name: "visitor",
		play: async (tools) => {
			const { open, page, shot, site, view } = tools;
			for (const [name, path, source] of placesOf(site)) {
				await open(path);
				const block = blockOf(page);
				await block.getByRole("button", { name: JOIN }).waitFor();
				await checkOneRow(block, TERMS);
				assert.equal(await footerOf(page).isVisible(), false, `two on ${path}`);
				await cardShot(tools, `${name}-block`, block);
				if (source === "entry-page" && name !== "tool") {
					continue;
				}
				await shot(`${name}-page`, { fullPage: true });
				const email = `reach.${name}.${view.name}@example.com`;
				forget(email);
				await block.getByRole("textbox", { name: "Email" }).fill(email);
				await block.getByRole("button", { name: JOIN }).click();
				await block.getByText("Check your inbox to confirm").waitFor();
				assert.equal(sourceOf(email), source);
				await cardShot(tools, `${name}-asked`, block);
			}
			// Elsewhere the footer has it as before.
			await open("/directory");
			await footerOf(page).waitFor();
		},
	},
	{
		name: "member",
		play: async (tools) => {
			const { context, open, page, site } = tools;
			const { rita } = site.reach;
			const [[, story], [, tool]] = placesOf(site);
			forget(rita.email);
			await signInAs(context, rita);
			await open(story);
			const block = blockOf(page);
			await block.getByRole("button", { name: JOIN }).click();
			// Joining here does not take the block away.
			await block.getByText("You're in.").waitFor();
			await cardShot(tools, "joined", block);
			await open(tool);
			await footerOf(page).waitFor();
			await block.waitFor({ state: "detached" });
			await cardShot(tools, "footer-subscribed", footerOf(page));
			forget(rita.email);
		},
	},
];
