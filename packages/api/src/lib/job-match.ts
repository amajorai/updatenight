import type { JobMatchReason } from "@updatenight/types/jobs";
import { stackKey } from "./jobs.ts";

/**
 * How well a job fits a person who is open to work, from what they put on
 * Update Night: the skills on their profile, the tools in their shared
 * stacks and the tags of their projects. Each tool of the job that the
 * person has counts (a skill most, a tool in a stack less, a project tag
 * least); a shared place or a remote job adds a little. Every point comes
 * with the reason, so the page can say why a job matched.
 */

export interface MatchCandidate {
	location: string;
	projects: { tags: string[]; title: string }[];
	skills: string[];
	stack: string[];
}

export interface MatchJob {
	location?: string | null;
	remote: string;
	stack?: string[] | null;
	title: string;
}

const WEIGHT = { skill: 1, stack: 0.8, project: 0.6 } as const;
/** The share of the score that the tools carry; place makes up the rest. */
const TOOLS_SHARE = 85;
const PLACE_BONUS = 15;
const REMOTE_BONUS = 10;
const PLACE_WORDS = /[^\p{L}]+/u;
const NOT_A_PLACE = new Set(["remote", "anywhere", "hybrid", "the", "and"]);

function placeWords(text: string): Set<string> {
	return new Set(
		text
			.toLowerCase()
			.split(PLACE_WORDS)
			.filter((word) => word.length >= 3 && !NOT_A_PLACE.has(word))
	);
}

function list(names: string[]): string {
	if (names.length <= 1) {
		return names[0] ?? "";
	}
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export interface MatchResult {
	reasons: JobMatchReason[];
	score: number;
}

/** The tools of a job by their compared key, first spelling kept. */
function jobTools(job: MatchJob): Map<string, string> {
	const tools = new Map<string, string>();
	for (const name of job.stack ?? []) {
		const key = stackKey(name);
		if (key && !tools.has(key)) {
			tools.set(key, name);
		}
	}
	return tools;
}

interface ToolHits {
	fromProjects: Map<string, string[]>;
	fromSkills: string[];
	fromStack: string[];
	points: number;
}

/** Where the person has each tool of the job: skill, stack or a project. */
function toolHits(tools: Map<string, string>, who: MatchCandidate): ToolHits {
	const skills = new Set(who.skills.map(stackKey));
	const stack = new Set(who.stack.map(stackKey));
	const hits: ToolHits = {
		fromSkills: [],
		fromStack: [],
		fromProjects: new Map(),
		points: 0,
	};
	for (const [key, name] of tools) {
		if (skills.has(key)) {
			hits.fromSkills.push(name);
			hits.points += WEIGHT.skill;
			continue;
		}
		if (stack.has(key)) {
			hits.fromStack.push(name);
			hits.points += WEIGHT.stack;
			continue;
		}
		const project = who.projects.find((p) =>
			p.tags.some((tag) => stackKey(tag) === key)
		);
		if (project) {
			const names = hits.fromProjects.get(project.title) ?? [];
			names.push(name);
			hits.fromProjects.set(project.title, names);
			hits.points += WEIGHT.project;
		}
	}
	return hits;
}

function toolReasons(hits: ToolHits): JobMatchReason[] {
	const reasons: JobMatchReason[] = [];
	if (hits.fromSkills.length > 0) {
		reasons.push({
			kind: "skill",
			text: `Your skills include ${list(hits.fromSkills)}`,
		});
	}
	if (hits.fromStack.length > 0) {
		const verb = hits.fromStack.length === 1 ? "is" : "are";
		reasons.push({
			kind: "stack",
			text: `${list(hits.fromStack)} ${verb} in your stack`,
		});
	}
	for (const [title, names] of hits.fromProjects) {
		reasons.push({
			kind: "project",
			text: `Your project ${title} uses ${list(names)}`,
		});
	}
	return reasons;
}

/** The points and reason of the place: a shared place, else fully remote. */
function placeReason(
	job: MatchJob,
	who: MatchCandidate
): { points: number; reason: JobMatchReason } | null {
	const theirs = placeWords(who.location);
	const shared = [...placeWords(job.location ?? "")].some((word) =>
		theirs.has(word)
	);
	if (shared && job.location) {
		return {
			points: PLACE_BONUS,
			reason: { kind: "location", text: `Based in ${job.location}, like you` },
		};
	}
	if (job.remote === "remote") {
		return {
			points: REMOTE_BONUS,
			reason: { kind: "remote", text: "Fully remote" },
		};
	}
	return null;
}

/**
 * The score (0 to 100) and the reasons. A job none of whose tools the
 * person has scores 0 with no reasons: place alone is no match.
 */
export function matchJob(job: MatchJob, who: MatchCandidate): MatchResult {
	const tools = jobTools(job);
	const hits = toolHits(tools, who);
	if (hits.points === 0) {
		return { score: 0, reasons: [] };
	}
	const reasons = toolReasons(hits);
	let score = (hits.points / tools.size) * TOOLS_SHARE;
	const place = placeReason(job, who);
	if (place) {
		score += place.points;
		reasons.push(place.reason);
	}
	return { score: Math.min(100, Math.round(score)), reasons };
}
