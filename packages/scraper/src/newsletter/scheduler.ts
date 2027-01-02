/**
 * The newsletter tick on the database, inside the API server and from the
 * command line (`bun run bulk newsletter`). Only the server that holds the
 * newsletter lease (lease.ts) acts on a tick, so two replicas never make or
 * start the same send. The rules of a tick are in tick.ts.
 */
import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { serverStop } from "@updatenight/config/server-stop";
import { NewsletterIssue } from "@updatenight/db";
import type {
	IssueStatus,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { makeWaitingBanners } from "./banner.ts";
import { sendImportConfirmations } from "./import-confirmations.ts";
import { buildIssue } from "./issue.ts";
import {
	acquireLease,
	LEASE_COLLECTION,
	type LeaseCollection,
	releaseLease,
} from "./lease.ts";
import { readerServices } from "./readers.ts";
import { resumeSends, startIssueSend } from "./run.ts";
import {
	NEWSLETTER_TICK_MS,
	type NewsletterScheduler,
	runNewsletterTick,
	startTickTimer,
	type TickIssue,
	type TickReport,
} from "./tick.ts";

type Env = Record<string, string | undefined>;

/** The lease outlives one tick, so its holder keeps it from tick to tick. */
export const NEWSLETTER_LEASE_MS = NEWSLETTER_TICK_MS + 2 * 60 * 1000;
export const NEWSLETTER_LEASE_NAME = "newsletter-tick";

async function findIssue(
	kind: NewsletterKind,
	periodKey: string
): Promise<TickIssue | null> {
	const row = await NewsletterIssue.findOne({ kind, periodKey })
		.select("_id status updatedAt")
		.lean<{ _id: unknown; status: IssueStatus; updatedAt?: Date } | null>();
	return row
		? { id: String(row._id), status: row.status, updatedAt: row.updatedAt }
		: null;
}

/** The lease collection of the database, as the lease functions call it. */
function leaseCollection(): LeaseCollection {
	const collection = NewsletterIssue.db.collection(LEASE_COLLECTION);
	return {
		findOneAndUpdate: (filter, update, options) =>
			collection.findOneAndUpdate(filter, update, options),
		updateOne: (filter, update) => collection.updateOne(filter, update),
	};
}

/** Who this process is, for the lease. */
export const LEASE_HOLDER = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

/** A batch of the confirmation emails import runs queued; 0 without a provider. */
async function confirmImports(
	env: Env,
	log: (line: string) => void
): Promise<number> {
	const services = readerServices({ env });
	if (!services) {
		return 0;
	}
	return await serverStop.hold("newsletter confirmations", () =>
		sendImportConfirmations({
			services,
			log,
			now: () => new Date(),
			sleep: serverStop.sleep,
			stopping: serverStop.stopping,
		})
	);
}

/** The tick on the database, when this process holds (or takes) the lease. */
export async function newsletterTick(
	env: Env = process.env,
	log: (line: string) => void = (line) => console.info(`[newsletter] ${line}`),
	alert?: (subject: string, text: string) => void
): Promise<TickReport | null> {
	const now = new Date();
	const holds = await acquireLease(leaseCollection(), {
		name: NEWSLETTER_LEASE_NAME,
		holder: LEASE_HOLDER,
		now,
		ttlMs: NEWSLETTER_LEASE_MS,
	});
	if (!holds) {
		return null;
	}
	return await runNewsletterTick(now, env, {
		...(alert ? { alert } : {}),
		build: buildIssue,
		confirmImports: () => confirmImports(env, log),
		findIssue,
		log,
		makeBanners: () => makeWaitingBanners({ log }),
		resume: () => resumeSends({ env, log }),
		start: (issueId) => startIssueSend(issueId, { env, log }),
	});
}

/**
 * Gives the lease up when this process holds it, so a server can take the
 * next tick at once (the command line does this when it is done).
 */
export async function releaseNewsletterLease(): Promise<void> {
	await releaseLease(leaseCollection(), {
		name: NEWSLETTER_LEASE_NAME,
		holder: LEASE_HOLDER,
		now: new Date(),
	});
}

/** Starts the tick timer of the server; null when the newsletter is off. */
export function startNewsletterScheduler(
	source: Env,
	deps: {
		/** Tells the team a tick failed or a send is overdue. */
		alert?: (subject: string, text: string) => void;
		clearTimer: (timer: unknown) => void;
		log: (line: string) => void;
		setTimer: (work: () => void, ms: number) => { unref?: () => void };
	}
): NewsletterScheduler | null {
	return startTickTimer(source, {
		...deps,
		tick: () => newsletterTick(source, deps.log, deps.alert),
	});
}
