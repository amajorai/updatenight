/**
 * robots.txt rules (RFC 9309) and a per-host request spacing for the deals
 * stage. Pure: the fetch and the clock come from the caller.
 */

export interface RobotsRule {
	allow: boolean;
	pattern: string;
}

export interface RobotsRules {
	/** The Crawl-delay of the matching group, in seconds. */
	crawlDelaySeconds?: number;
	rules: RobotsRule[];
}

interface RobotsGroup {
	agents: string[];
	crawlDelaySeconds?: number;
	rules: RobotsRule[];
}

export const ALLOW_ALL: RobotsRules = { rules: [] };
export const DISALLOW_ALL: RobotsRules = {
	rules: [{ allow: false, pattern: "/" }],
};

const COMMENT_RE = /#.*$/;
const LINE_RE = /\r?\n/;
const REGEX_SPECIAL_RE = /[.+?^${}()|[\]\\]/g;
const STAR_RE = /\*/g;
const ROBOTS_PATH = "/robots.txt";

function readLine(raw: string): { key: string; value: string } | undefined {
	const line = raw.replace(COMMENT_RE, "").trim();
	const colon = line.indexOf(":");
	if (colon <= 0) {
		return;
	}
	return {
		key: line.slice(0, colon).trim().toLowerCase(),
		value: line.slice(colon + 1).trim(),
	};
}

/** Adds an Allow, Disallow or Crawl-delay line to its group. */
function addGroupLine(
	group: RobotsGroup,
	line: { key: string; value: string }
): void {
	if ((line.key === "allow" || line.key === "disallow") && line.value) {
		group.rules.push({ allow: line.key === "allow", pattern: line.value });
		return;
	}
	if (line.key === "crawl-delay") {
		const seconds = Number(line.value);
		if (Number.isFinite(seconds) && seconds >= 0) {
			group.crawlDelaySeconds = seconds;
		}
	}
}

function parseGroups(text: string): RobotsGroup[] {
	const groups: RobotsGroup[] = [];
	let current: RobotsGroup | undefined;
	let lastWasAgent = false;
	for (const raw of text.split(LINE_RE)) {
		const line = readLine(raw);
		if (!line) {
			continue;
		}
		if (line.key === "user-agent") {
			if (!(current && lastWasAgent)) {
				current = { agents: [], rules: [] };
				groups.push(current);
			}
			current.agents.push(line.value.toLowerCase());
			lastWasAgent = true;
			continue;
		}
		lastWasAgent = false;
		if (current) {
			addGroupLine(current, line);
		}
	}
	return groups;
}

function agentMatches(agent: string, token: string): boolean {
	return (agent.split("/")[0] ?? "").trim() === token;
}

/**
 * The rules for one crawler from a robots.txt: the groups that name its
 * product token, or else the "*" groups, merged.
 */
export function parseRobots(text: string, productToken: string): RobotsRules {
	const token = productToken.toLowerCase();
	const groups = parseGroups(text);
	const own = groups.filter((group) =>
		group.agents.some((agent) => agentMatches(agent, token))
	);
	const chosen =
		own.length > 0 ? own : groups.filter((group) => group.agents.includes("*"));
	const delays = chosen
		.map((group) => group.crawlDelaySeconds)
		.filter((delay): delay is number => delay !== undefined);
	return {
		rules: chosen.flatMap((group) => group.rules),
		crawlDelaySeconds: delays.length > 0 ? Math.max(...delays) : undefined,
	};
}

function patternMatches(pattern: string, path: string): boolean {
	const anchored = pattern.endsWith("$");
	const body = anchored ? pattern.slice(0, -1) : pattern;
	const source = body.replace(REGEX_SPECIAL_RE, "\\$&").replace(STAR_RE, ".*");
	return new RegExp(`^${source}${anchored ? "$" : ""}`).test(path);
}

/**
 * Whether a path (with its query) may be fetched: the longest matching
 * rule decides, Allow wins a tie, no match means allowed.
 */
export function isPathAllowed(rules: RobotsRules, path: string): boolean {
	if (path === ROBOTS_PATH) {
		return true;
	}
	let best: RobotsRule | undefined;
	for (const rule of rules.rules) {
		if (!patternMatches(rule.pattern, path)) {
			continue;
		}
		const longer = !best || rule.pattern.length > best.pattern.length;
		const tieAllow =
			best !== undefined &&
			rule.pattern.length === best.pattern.length &&
			rule.allow;
		if (longer || tieAllow) {
			best = rule;
		}
	}
	return best ? best.allow : true;
}

export interface HostThrottle {
	/** Waits until a request to `host` may go, `intervalMs` after the last. */
	wait: (host: string, intervalMs?: number) => Promise<void>;
}

/**
 * Spaces requests to one host at least `minIntervalMs` apart (a longer
 * Crawl-delay is passed per call). Slots are reserved before the wait, so
 * parallel callers for the same host queue up instead of racing.
 */
export function createHostThrottle(options: {
	minIntervalMs: number;
	now?: () => number;
	sleep?: (ms: number) => Promise<void>;
}): HostThrottle {
	const now = options.now ?? Date.now;
	const sleep =
		options.sleep ??
		((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
	const nextSlot = new Map<string, number>();
	return {
		async wait(host, intervalMs = options.minIntervalMs) {
			const current = now();
			const slot = Math.max(current, nextSlot.get(host) ?? 0);
			nextSlot.set(host, slot + Math.max(intervalMs, options.minIntervalMs));
			if (slot > current) {
				await sleep(slot - current);
			}
		},
	};
}
