/**
 * `bun run bulk deal-invites --campaign <slug> --kind invite|reminder
 * [--dry-run] [--out <dir>]`: a dry run against the local database. It
 * writes OutboundEmail rows with status "dry-run" and one JSON file per
 * planned email, and sends nothing. Both routes (Resend for opted-in
 * contacts, cold for the rest) are dry runs; the cold path stays off, so
 * contacts without consent show as skipped.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OutboundEmailKind } from "@updatenight/types/deals";
import { dryRunProviders } from "./provider.ts";
import { type DealInviteRunResult, runDealInvites } from "./run.ts";
import { createMongoStore } from "./store.ts";
import type { InviteLinks } from "./template.ts";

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
 * Stand-in links for the dry run. The signed form and unsubscribe links
 * come with the send path; these only show where they go in the email.
 */
export const DRY_RUN_LINKS: InviteLinks = (contact, campaign) => ({
	formUrl: `https://updatenight.com/deals/submit?campaign=${encodeURIComponent(campaign.slug)}&token=DRY-RUN-${contact._id}`,
	unsubscribeUrl: `https://updatenight.com/deals/unsubscribe?token=DRY-RUN-${contact._id}`,
});

export interface DealInvitesCommandOptions {
	campaign: string;
	kind: OutboundEmailKind;
	out?: string;
}

function emailKind(value: string | undefined): OutboundEmailKind {
	if (value !== "invite" && value !== "reminder") {
		throw new Error("--kind must be invite or reminder");
	}
	return value;
}

/** The options after `deal-invites`. --dry-run is accepted: it is the only mode. */
export function parseDealInviteArgs(
	argv: readonly string[]
): DealInvitesCommandOptions {
	let campaign: string | undefined;
	let kind: OutboundEmailKind | undefined;
	let out: string | undefined;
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
	return { campaign, kind, out };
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

export function formatRunResult(result: DealInviteRunResult): string[] {
	const lines: string[] = [];
	if (result.stopped) {
		lines.push(`deal-invites: campaign stopped: ${result.stopped}`);
	}
	lines.push(
		`deal-invites (dry run): eligible ${result.eligible}, planned ${result.planned} (resend ${result.plannedByRoute.resend}, cold ${result.plannedByRoute.cold}), capped ${result.capped}, withdrawn ${result.withdrawn}, failed ${result.failed}, daily cap ${result.dailyCap}, counted today ${result.sentToday}`
	);
	const skipped = Object.entries(result.skipped);
	lines.push(
		skipped.length === 0
			? "deal-invites: skipped none"
			: `deal-invites: skipped ${skipped.map(([reason, count]) => `${reason} ${count}`).join(", ")}`
	);
	return lines;
}

/** Runs the dry run against the local database and prints the counts. */
export async function runDealInvitesCommand(
	options: DealInvitesCommandOptions
): Promise<void> {
	const databaseUrl = process.env.DATABASE_URL ?? "";
	if (!isLocalMongoUrl(databaseUrl)) {
		throw new Error(
			"deal-invites only runs against the local database on port 27018 (DATABASE_URL on localhost:27018)"
		);
	}
	const db = await import("@updatenight/db");
	await db.connectMongo();
	const now = new Date();
	const out = options.out ?? defaultOutDir(options.campaign, now);
	const result = await runDealInvites({
		campaignSlug: options.campaign,
		kind: options.kind,
		now,
		links: DRY_RUN_LINKS,
		providers: dryRunProviders(out),
		store: createMongoStore({
			Campaign: db.Campaign,
			Deal: db.Deal,
			MerchantContact: db.MerchantContact,
			OutboundEmail: db.OutboundEmail,
		}),
	});
	for (const line of formatRunResult(result)) {
		console.log(line);
	}
	if (result.planned > 0) {
		console.log(`deal-invites: messages written to ${out}`);
	}
}
