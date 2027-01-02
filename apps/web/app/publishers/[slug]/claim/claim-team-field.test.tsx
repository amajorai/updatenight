import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ClaimTeamField } from "./claim-team-field";
import { type ClaimTeam, loadClaimTeams } from "./claim-teams";

const TEAM: ClaimTeam = { id: "team-1", name: "Acme", slug: "acme" };
const NO_TEAM = "have a publisher team yet";
const NOT_LOADED = "We could not load your publisher teams.";

function field(teams: ClaimTeam[] | null, value = ""): string {
	return renderToStaticMarkup(
		<ClaimTeamField
			disabled={false}
			loading={false}
			onChange={() => undefined}
			onRetry={() => undefined}
			teams={teams}
			value={value}
		/>
	);
}

describe("the team that claims a publisher page", () => {
	test("a list that failed is not an empty one", async () => {
		expect(
			await loadClaimTeams(() =>
				Promise.resolve({ data: null, error: { status: 500 } })
			)
		).toBeNull();
		expect(
			await loadClaimTeams(() => Promise.reject(new Error("no connection")))
		).toBeNull();
		expect(
			await loadClaimTeams(() => Promise.resolve({ data: [], error: null }))
		).toEqual([]);
		expect(
			await loadClaimTeams(() => Promise.resolve({ data: [TEAM], error: null }))
		).toEqual([TEAM]);
	});

	test("a failed load offers another try, and never a second team", () => {
		const html = field(null);
		expect(html).toContain(NOT_LOADED);
		expect(html).toContain("Try again");
		expect(html).not.toContain(NO_TEAM);
	});

	test("without a team it leads to making one, else it shows the picked one", () => {
		expect(field([])).toContain(NO_TEAM);
		const html = field([TEAM], TEAM.id);
		expect(html).toContain("Acme");
		expect(html).not.toContain(NOT_LOADED);
	});
});
