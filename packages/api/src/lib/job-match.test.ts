import { expect, test } from "bun:test";
import { type MatchCandidate, matchJob } from "./job-match.ts";

const job = {
	title: "Frontend engineer",
	remote: "remote",
	location: "",
	stack: ["TypeScript", "React", "Next.js", "Postgres"],
};

const nobody: MatchCandidate = {
	location: "",
	projects: [],
	skills: [],
	stack: [],
};

test("a job with none of the person's tools is no match, even in the same place", () => {
	const result = matchJob(
		{ ...job, remote: "onsite", location: "Singapore" },
		{ ...nobody, skills: ["Rust"], location: "Singapore" }
	);
	expect(result).toEqual({ score: 0, reasons: [] });
	expect(
		matchJob({ ...job, stack: [] }, { ...nobody, skills: ["React"] })
	).toEqual({ score: 0, reasons: [] });
});

test("every tool the person has counts, with the reason it matched", () => {
	const result = matchJob(job, {
		location: "Berlin",
		skills: ["typescript", "reactjs"],
		stack: ["Next.js"],
		projects: [{ title: "Ledger", tags: ["postgresql"] }],
	});
	expect(result.reasons.map((r) => r.text)).toEqual([
		"Your skills include TypeScript and React",
		"Next.js is in your stack",
		"Your project Ledger uses Postgres",
		"Fully remote",
	]);
	// (1 + 1 + 0.8 + 0.6) / 4 * 85 + 10 = 82.25
	expect(result.score).toBe(82);
});

test("skills weigh more than a stack, and a stack more than a project", () => {
	const one = { ...job, stack: ["Go"], remote: "onsite" };
	const skill = matchJob(one, { ...nobody, skills: ["golang"] }).score;
	const stack = matchJob(one, { ...nobody, stack: ["Go"] }).score;
	const project = matchJob(one, {
		...nobody,
		projects: [{ title: "Tiny", tags: ["go"] }],
	}).score;
	expect(skill).toBe(85);
	expect(skill).toBeGreaterThan(stack);
	expect(stack).toBeGreaterThan(project);
});

test("a shared place adds to the score and says so; the top is 100", () => {
	const result = matchJob(
		{ ...job, remote: "hybrid", location: "Singapore", stack: ["React"] },
		{ ...nobody, skills: ["React"], location: "Singapore, SG" }
	);
	expect(result.score).toBe(100);
	expect(result.reasons.at(-1)).toEqual({
		kind: "location",
		text: "Based in Singapore, like you",
	});
});
