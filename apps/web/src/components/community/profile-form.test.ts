import { describe, expect, it } from "bun:test";
import { readProfileForm } from "./profile-form";

function formWith(websiteUrl: string): FormData {
	const form = new FormData();
	form.set("displayName", "Ada");
	form.set("handle", "ada");
	form.set("websiteUrl", websiteUrl);
	return form;
}

describe("readProfileForm", () => {
	it("sends an emptied website, so the saved one goes away", () => {
		const sent = JSON.parse(JSON.stringify(readProfileForm(formWith(" "))));
		expect(sent.websiteUrl).toBe("");
	});

	it("sends the website that is filled in", () => {
		const { websiteUrl } = readProfileForm(formWith("https://ada.example"));
		expect(websiteUrl).toBe("https://ada.example");
	});
});
