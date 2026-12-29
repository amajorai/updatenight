import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentOnboardingCard } from "./agent-onboarding-card";

describe("the MCP, skill and CLI card of the home page", () => {
	test("each row opens its docs page in the same tab", () => {
		const html = renderToStaticMarkup(<AgentOnboardingCard welcome={false} />);
		const order = ["/docs/mcp", "/docs/skill", "/docs/cli"].map((href) =>
			html.indexOf(`href="${href}"`)
		);
		expect(order.every((at) => at > 0)).toBe(true);
		expect(order.toSorted((a, b) => a - b)).toEqual(order);
		expect(html).toContain("MCP server");
		expect(html).toContain("Agent skill");
		expect(html).toContain("CLI");
		expect(html).not.toContain("_blank");
	});

	test("the setup button shows only without the welcome banner", () => {
		expect(
			renderToStaticMarkup(<AgentOnboardingCard welcome={false} />)
		).toContain("Onboard your agent");
		expect(renderToStaticMarkup(<AgentOnboardingCard welcome />)).not.toContain(
			"Onboard your agent"
		);
	});
});
