// GitHub as the todo import asks it (feature-todos.scenes.mjs). Tess closed
// an issue and merged a pull request just now, and around them is everything
// that is not hers to show. Bea merged more than one run of the import reads.

export const TESS = { id: "7100123", login: "tess-merge" };
export const BEA = { id: "7100124", login: "bea-busy" };
/** What Bea merged, one every ten seconds from two hours ago. */
export const MERGED = 300;
const PER_PAGE = 50;

/** What a scene changes and reads: a repository made private, the questions. */
export const hub = { asked: [], shut: false };

const LAMP = { id: "R_lamp", name: "tess-merge/harbour-lamp" };
const GATE = { id: "R_gate", name: "tess-merge/harbour-gate" };
const HOUR_MS = 3_600_000;

const json = (body, status = 200) =>
	new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json" },
		status,
	});

const result = (nr, kind, title, more = {}) => {
	const { by = Number(TESS.id), isPrivate = false, repo = LAMP } = more;
	const at = new Date(Date.now() - (more.ago ?? 0)).toISOString();
	const isPull = kind === "pull";
	return {
		__typename: isPull ? "PullRequest" : "Issue",
		id: `made-up-${nr}`,
		repository: { id: repo.id, isPrivate, nameWithOwner: repo.name },
		title,
		updatedAt: at,
		url: `https://github.com/${repo.name}/${isPull ? "pull" : "issues"}/${nr}`,
		...(isPull
			? { author: { databaseId: by }, merged: true, mergedAt: at }
			: {
					closedAt: at,
					timelineItems: { nodes: [{ actor: { databaseId: by } }] },
				}),
	};
};

const found = (nodes) => ({ nodes, pageInfo: { hasNextPage: false } });

const busyFrom = Date.now() - 2 * HOUR_MS;
const busyDay = Array.from({ length: MERGED }, (_, nr) =>
	result(1000 + nr, "pull", `Small change ${nr + 1}`, {
		ago: Date.now() - busyFrom - nr * 10_000,
		by: Number(BEA.id),
	})
);

/** The oldest change first, 50 in an answer, as GitHub does it. */
function searchBusy({ merged = "" }) {
	const from = new Date(merged.match(/updated:>=(\S+)/)?.[1] ?? 0);
	const left = busyDay.filter(({ updatedAt }) => new Date(updatedAt) >= from);
	return {
		merged: {
			nodes: left.slice(0, PER_PAGE),
			pageInfo: { endCursor: "next", hasNextPage: left.length > PER_PAGE },
		},
	};
}

function search() {
	const closed = result(21, "issues", "The lamp stays dark after a restart");
	return {
		assigned: found([closed]),
		merged: found([
			result(22, "pull", "Open the gate with one key", { repo: GATE }),
			result(23, "pull", "Merged long before the switch", {
				ago: 48 * HOUR_MS,
			}),
			result(24, "pull", "Work in a private place", { isPrivate: true }),
			// One that our token may not see: GitHub leaves its place empty.
			null,
		]),
		opened: found([closed]),
		owned: found([
			closed,
			result(25, "issues", "Closed by somebody else", { by: 99 }),
		]),
	};
}

/** The answer to the import, or null when somebody else asks. */
export async function todoGithub(request) {
	const { pathname } = new URL(request.url);
	const person = [TESS, BEA].find(({ id }) => pathname === `/user/${id}`);
	if (person) {
		return json({ id: Number(person.id), login: person.login });
	}
	if (pathname !== "/graphql") {
		return null;
	}
	const { variables } = await request.json();
	if (variables.ids) {
		return json({
			data: {
				nodes: variables.ids.map((id) =>
					[LAMP.id, GATE.id].includes(id)
						? { id, isPrivate: id === GATE.id && hub.shut }
						: null
				),
			},
		});
	}
	if (variables.merged?.includes(`author:${BEA.login}`)) {
		return json({ data: searchBusy(variables) });
	}
	hub.asked.push(variables);
	return json({
		data: search(),
		errors: [{ message: "Resource protected", type: "FORBIDDEN" }],
	});
}
