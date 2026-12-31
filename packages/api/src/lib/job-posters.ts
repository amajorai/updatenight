import { isObjectId } from "@updatenight/db/object-id";
import { connectedDb } from "./connected-db.ts";
import type { JobRow } from "./jobs.ts";
import { domainCovers, isFreeMail } from "./shared-hosts.ts";
import { storedIds } from "./stored-ids.ts";

/**
 * Whether the person who posted a job really works there, as far as an email
 * address can tell: they are still in the team, and their account's address
 * is confirmed and is on a domain the team has verified. Only the yes or no
 * leaves this file, never the address or who the poster is.
 */

type PostedJob = Pick<JobRow, "_id" | "createdBy" | "orgId">;

/** The mail domain of a confirmed address that can prove a company. */
export function workMailDomain(user: {
	email?: string | null;
	emailVerified?: boolean | null;
}): string | null {
	if (user.emailVerified !== true) {
		return null;
	}
	const domain = user.email?.toLowerCase().split("@").at(-1)?.trim() ?? "";
	return domain && !isFreeMail(domain) ? domain : null;
}

async function readPosters(jobs: readonly PostedJob[]): Promise<Set<string>> {
	const posterIds = [
		...new Set(jobs.map((job) => job.createdBy ?? "").filter(isObjectId)),
	];
	if (posterIds.length === 0) {
		return new Set();
	}
	const orgIds = [...new Set(jobs.map((job) => job.orgId))];
	const { client, DomainVerification, User } = await connectedDb();
	const [users, domains, members] = await Promise.all([
		User.find({ _id: { $in: posterIds } })
			.select("email emailVerified")
			.lean<{ _id: unknown; email?: string; emailVerified?: boolean }[]>(),
		DomainVerification.find({
			orgId: { $in: orgIds },
			status: "verified",
		})
			.select("orgId domain")
			.lean<{ domain: string; orgId: string }[]>(),
		client
			.db()
			.collection("member")
			.find({
				organizationId: { $in: storedIds(orgIds) },
				userId: { $in: storedIds(posterIds) },
			})
			.toArray(),
	]);
	const mailOf = new Map(
		users.map((user) => [String(user._id), workMailDomain(user)])
	);
	const verified = jobs.filter((job) => {
		const mail = mailOf.get(job.createdBy ?? "");
		return (
			mail &&
			members.some(
				(row) =>
					String(row.organizationId) === job.orgId &&
					String(row.userId) === job.createdBy
			) &&
			domains.some(
				(row) => row.orgId === job.orgId && domainCovers(row.domain, mail)
			)
		);
	});
	return new Set(verified.map((job) => String(job._id)));
}

/**
 * The ids of the jobs whose poster is verified. A failed read marks nobody
 * verified: the jobs still list.
 */
export async function verifiedPosterJobs(
	jobs: readonly PostedJob[]
): Promise<Set<string>> {
	try {
		return await readPosters(jobs);
	} catch (error) {
		const name = error instanceof Error ? error.name : "unknown error";
		console.error(`[jobs] could not check who posted: ${name}`);
		return new Set();
	}
}
