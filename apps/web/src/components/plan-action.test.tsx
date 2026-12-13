import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PANEL_ACTION_SOLID } from "./gallery/gallery-classes";
import { PlanAction, planActionFor } from "./plan-action";

const MANAGE = /<button[^>]*>Manage subscription<\/button>/;
const UPGRADE = /<a[^>]*href="\/pricing"[^>]*>Upgrade<\/a>/;

describe("plan action on the account page", () => {
	test("a paid plan gets Manage subscription and no Upgrade", () => {
		for (const tier of ["pro", "studio", "team", "lifetime"]) {
			expect(planActionFor(tier)).toBe("manage");
			const html = renderToStaticMarkup(<PlanAction tier={tier} />);
			const button = html.match(MANAGE)?.[0];
			expect(button).toBeDefined();
			expect(button).toContain(`class="${PANEL_ACTION_SOLID}"`);
			expect(html).not.toMatch(UPGRADE);
		}
	});

	test("the free plan gets Upgrade and no Manage subscription", () => {
		expect(planActionFor("free")).toBe("upgrade");
		const html = renderToStaticMarkup(<PlanAction tier="free" />);
		expect(html).toMatch(UPGRADE);
		expect(html).not.toContain("Manage subscription");
	});

	test("a plan that could not be read gets neither", () => {
		for (const tier of ["unavailable", ""]) {
			expect(planActionFor(tier)).toBeNull();
			expect(renderToStaticMarkup(<PlanAction tier={tier} />)).toBe("");
		}
	});
});
