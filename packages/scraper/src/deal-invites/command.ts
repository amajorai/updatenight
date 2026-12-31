/**
 * `bun run bulk deal-invites --campaign <slug> --kind invite|reminder
 * [--dry-run] [--out <dir>]`.
 *
 * Sending is OFF. A run is a dry run against the local database unless
 * BOTH switches are set (DEALS_EMAIL_ENABLED and
 * DEALS_EMAIL_TEMPLATE_APPROVED, see send-gate.ts) and --dry-run is not
 * given. A dry run writes OutboundEmail rows with status "dry-run" and one
 * JSON file per planned email, and sends nothing.
 *
 * With both switches set, opted-in contacts go through useSend. The cold
 * route (scraped addresses without consent) is a dry run always and its
 * path stays off, so those contacts show as skipped.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readDealTokenKeys } from "@updatenight/db/deal-tokens";
import type { OutboundEmailKind } from "@updatenight/types/deals";
import { DEFAULT_DEAL_INVITE_CONFIG, type DealInviteConfig } from "./config.ts";
import {
	DEALS_SITE_URL_ENV,
	publicOrigin,
	readLinkOrigins,
	signedInviteLinks,
} from "./links.ts";
import { dryRunProviders, type EmailProviders } from "./provider.ts";
import { type DealInviteRunResult, runDealInvites } from "./run.ts";
import { readSendGate, type SendGate } from "./send-gate.ts";
import { createMongoStore } from "./store.ts";
import type { InviteLinks } from "./template.ts";
import {
	sendProviders,
	USESEND_FROM_ENV,
	USESEND_KEY_ENV,
	USESEND_URL_ENV,
} from "./usesend-provider.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const MONGO_URL_HOSTS_RE = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i;
// A host name or a bracketed IPv6 address, then an optional port.
const HOST_PORT_RE = /^(\[[^\]]*\]|[^:[\]]*)(?::(\d*))?$/;
const MONGO_PLAIN_SCHEME_RE = /^mongodb:\/\//i;
const CAMPAIGN_SLUG_RE = /^[a-z0-9]+(?:[-.][a-z0-9]+)*$/;
const STAMP_UNSAFE_RE = /[:.]/g;

/** The hosts of a mongodb:// or mongodb+srv:// URL, lower case. */
export function mongoHosts(url: string): string[] {
	const match = MONGO_URL_HOSTS_RE.exec(url.trim());
	if (!match?.[1]) {
		return [];
	}
	return match[1].split(",").map((hostPort) => {
		const host = hostPort.trim().toLowerCase();
		if (host.startsWith("[")) {
			return host.slice(0, host.indexOf("]") + 1);
		}
		return host.split(":")[0] ?? host;
	});
}

/**
 * The one port a local run may use. Port 27017 holds the dev data that is
 * shipped to production, so it is refused like any other port.
 */
export const LOCAL_MONGO_PORT = "27018";

/** The host and port pairs of a mongodb:// URL. A missing port is "". */
export function mongoHostPorts(url: string): { host: string; port: string }[] {
	const match = MONGO_URL_HOSTS_RE.exec(url.trim());
	if (!match?.[1]) {
		return [];
	}
	return match[1].split(",").map((entry) => {
		const hostPort = entry.trim().toLowerCase();
		const parts = HOST_PORT_RE.exec(hostPort);
		// Anything that is not host or host:port keeps no port, so it is
		// refused by the local check.
		return parts
			? { host: parts[1] ?? "", port: parts[2] ?? "" }
			: { host: hostPort, port: "" };
	});
}

/**
 * True when every host of the URL is this machine on port 27018, written
 * out. A URL without a port means 27017 and is refused, and so is a
 * mongodb+srv URL, which names no port at all.
 */
export function isLocalMongoUrl(url: string): boolean {
	if (!MONGO_PLAIN_SCHEME_RE.test(url.trim())) {
		return false;
	}
	const hosts = mongoHostPorts(url);
	return (
		hosts.length > 0 &&
		hosts.every(
			({ host, port }) => LOCAL_HOSTS.has(host) && port === LOCAL_MONGO_PORT
		)
	);
}

/**
 * Stand-in links for the dry run, on the same site address as the signed
 * ones. The signed form and unsubscribe links come with the send path; these
 * only show where they go in the email.
 */
export function dryRunLinks(siteUrl: string): InviteLinks {
	const site = publicOrigin(DEALS_SITE_URL_ENV, siteUrl);
	return (contact, campaign) => ({
		formUrl: `${site}/deals/submit?campaign=${encodeURIComponent(campaign.slug)}&token=DRY-RUN-${contact._id}`,
		unsubscribeUrl: `${site}/deals/unsubscribe?token=DRY-RUN-${contact._id}`,
	});
}

export interface DealInvitesCommandOptions {
	campaign: string;
	/**
	 * Set when --dry-run was NOT given. The run may then deliver, and only
	 * when both switches of the send gate are set as well.
	 */
	deliver?: true;
	kind: OutboundEmailKind;
	out?: string;
}

function emailKind(value: string | undefined): OutboundEmailKind {
	if (value !== "invite" && value !== "reminder") {
		throw new Error("--kind must be invite or reminder");
	}
	return value;
}

/**
 * The options after `deal-invites`. With --dry-run nothing is delivered
 * whatever the switches say; without it the send gate decides.
 */
export function parseDealInviteArgs(
	argv: readonly string[]
): DealInvitesCommandOptions {
	let campaign: string | undefined;
	let kind: OutboundEmailKind | undefined;
	let out: string | undefined;
	let dryRun = false;
	for (let i = 0; i < argv.length; i++) {
		const flag = argv[i];
		const value = argv[i + 1];
		switch (flag) {
			case "--campaign":
				if (!(value && CAMPAIGN_SLUG_RE.test(value))) {
					throw new Error("--campaign needs a campaign slug");
				}
				campaign = value;
				i++;
				break;
			case "--kind":
				kind = emailKind(value);
				i++;
				break;
			case "--out":
				if (!value) {
					throw new Error("--out needs a folder");
				}
				out = value;
				i++;
				break;
			case "--dry-run":
				dryRun = true;
				break;
			default:
				throw new Error(`Unknown deal-invites option ${flag}`);
		}
	}
	if (!campaign) {
		throw new Error("deal-invites needs --campaign <slug>");
	}
	if (!kind) {
		throw new Error("deal-invites needs --kind invite|reminder");
	}
	return dryRun
		? { campaign, kind, out }
		: { campaign, kind, out, deliver: true };
}

/** Outside the repo, so a dry run leaves no files in the worktree. */
export function defaultOutDir(
	campaign: string,
	now: Date,
	base: string = tmpdir()
): string {
	const stamp = now.toISOString().replace(STAMP_UNSAFE_RE, "-");
	return join(base, "updatenight-deal-invites", `${campaign}-${stamp}`);
}

export function formatRunResult(
	result: Omit<DealInviteRunResult, "sent"> & { sent?: number },
	mode: RunMode = "dry run"
): string[] {
	const lines: string[] = [];
	if (result.stopped) {
		lines.push(`deal-invites: campaign stopped: ${result.stopped}`);
	}
	if (mode === "send") {
		lines.push(`deal-invites (send): delivered ${result.sent ?? 0}`);
	}
	lines.push(
		`deal-invites (${mode}): eligible ${result.eligible}, planned ${result.planned} (optin ${result.plannedByRoute.optin}, cold ${result.plannedByRoute.cold}), capped ${result.capped}, withdrawn ${result.withdrawn}, failed ${result.failed}, no answer ${result.unanswered}, daily cap ${result.dailyCap}, counted today ${result.sentToday}`
	);
	const skipped = Object.entries(result.skipped);
	lines.push(
		skipped.length === 0
			? "deal-invites: skipped none"
			: `deal-invites: skipped ${skipped.map(([reason, count]) => `${reason} ${count}`).join(", ")}`
	);
	return lines;
}

export type RunMode = "dry run" | "send";

export interface CommandPlan {
	/** The run's settings: the defaults, with the From of OUTREACH_EMAIL_FROM. */
	config: DealInviteConfig;
	gate: SendGate;
	links: InviteLinks;
	mode: RunMode;
	/** Lines that say what the run will do and why, without any secret. */
	notes: string[];
	providers: EmailProviders;
}

const DRY_RUN_FLAG_GATE: SendGate = {
	open: false,
	approvedVersion: null,
	closedBy: ["--dry-run was given"],
};

/**
 * The run's settings. OUTREACH_EMAIL_FROM, when set, is the From of the
 * opted-in route (the address on the domain the outreach key may send from).
 */
export function dealInviteConfig(
	env: Record<string, string | undefined>
): DealInviteConfig {
	const from = env[USESEND_FROM_ENV]?.trim();
	if (!from) {
		return DEFAULT_DEAL_INVITE_CONFIG;
	}
	return {
		...DEFAULT_DEAL_INVITE_CONFIG,
		fromByRoute: { ...DEFAULT_DEAL_INVITE_CONFIG.fromByRoute, optin: from },
	};
}

/**
 * Decides what a run does before anything is read: a dry run, or a send.
 * A send needs every one of these, and anything missing is a refusal, never
 * a quiet fallback to something weaker: no --dry-run, both switches of the
 * send gate, a signing secret for the links and the outreach useSend key
 * (OUTREACH_USESEND_API_KEY). A dry run
 * needs the local database on port 27018.
 */
export function planDealInvitesCommand(
	options: DealInvitesCommandOptions,
	env: Record<string, string | undefined>,
	out: string
): CommandPlan {
	const gate = options.deliver === true ? readSendGate(env) : DRY_RUN_FLAG_GATE;
	const keys = readDealTokenKeys(env);
	const origins = readLinkOrigins(env);
	const signed = keys ? signedInviteLinks({ keys, ...origins }) : null;
	if (!gate.open) {
		if (!isLocalMongoUrl(env.DATABASE_URL ?? "")) {
			throw new Error(
				"deal-invites only runs against the local database on port 27018 (DATABASE_URL on localhost:27018)"
			);
		}
		return {
			config: dealInviteConfig(env),
			mode: "dry run",
			gate,
			links: signed ?? dryRunLinks(origins.siteUrl),
			providers: dryRunProviders(out),
			notes: [
				`deal-invites: sending is OFF (${gate.closedBy.join("; ")}). Dry run only.`,
				signed
					? "deal-invites: links carry signed tokens"
					: "deal-invites: no signing secret, links carry stand-in tokens",
			],
		};
	}
	if (!signed) {
		throw new Error(
			"deal-invites can not send without DEALS_TOKEN_SECRET: the links would not work"
		);
	}
	return {
		config: dealInviteConfig(env),
		mode: "send",
		gate,
		links: signed,
		// Reads both switches again before every email.
		providers: sendProviders({
			apiKey: env[USESEND_KEY_ENV],
			url: env[USESEND_URL_ENV],
			dir: out,
			gate: () => readSendGate(env),
		}),
		notes: [
			"deal-invites: sending is ON for opted-in contacts through useSend. The cold route is a dry run.",
		],
	};
}

/**
 * Runs the invites: a dry run against the local database unless both
 * switches are set, and prints the counts.
 */
export async function runDealInvitesCommand(
	options: DealInvitesCommandOptions
): Promise<void> {
	const now = new Date();
	const out = options.out ?? defaultOutDir(options.campaign, now);
	const plan = planDealInvitesCommand(options, process.env, out);
	for (const note of plan.notes) {
		console.log(note);
	}
	const db = await import("@updatenight/db");
	await db.connectMongo();
	const result = await runDealInvites({
		campaignSlug: options.campaign,
		config: plan.config,
		kind: options.kind,
		now,
		gate: plan.gate,
		links: plan.links,
		providers: plan.providers,
		store: createMongoStore({
			Campaign: db.Campaign,
			Deal: db.Deal,
			MerchantContact: db.MerchantContact,
			OutboundEmail: db.OutboundEmail,
		}),
	});
	for (const line of formatRunResult(result, plan.mode)) {
		console.log(line);
	}
	if (result.planned > 0) {
		console.log(`deal-invites: messages written to ${out}`);
	}
}
