// The admin mail address rules: list, save and remove, over a store and a
// Cloudflare client that are passed in, so the tests use fakes of both.

import type {
	AdminMailRecord,
	AdminMailStore,
	AdminMailUser,
} from "@updatenight/db/admin-mail";
import { HandleTakenError } from "@updatenight/db/admin-mail";
import { canManageMail, isMailOwner, type MailActor } from "./access.ts";
import {
	type CloudflareEmailClient,
	CloudflareError,
	ForeignRuleError,
} from "./cloudflare.ts";
import {
	checkDestination,
	checkHandle,
	MAIL_DOMAIN,
	mailAddress,
} from "./handle.ts";

export interface MailRow {
	address: string | null;
	canEdit: boolean;
	destination: string | null;
	email: string;
	handle: string | null;
	name: string;
	userId: string;
	/** Whether Cloudflare has verified the destination; null when unknown. */
	verified: boolean | null;
}

export interface MailList {
	/** False when Cloudflare could not be asked about the destinations. */
	cloudflareOk: boolean;
	domain: string;
	isOwner: boolean;
	rows: MailRow[];
	viewerId: string;
}

export type Outcome<T> =
	| { ok: true; value: T }
	| { error: string; ok: false; status: 400 | 403 | 404 | 409 | 502 };

export interface MailContext {
	actor: MailActor;
	client: CloudflareEmailClient;
	owners: Set<string>;
	store: AdminMailStore;
}

function row(
	user: AdminMailUser,
	record: AdminMailRecord | undefined,
	verified: Map<string, boolean> | null,
	canEdit: boolean
): MailRow {
	return {
		userId: user.id,
		name: user.name,
		email: user.email,
		handle: record?.handle ?? null,
		address: record ? mailAddress(record.handle) : null,
		destination: record?.destination ?? null,
		verified:
			record && verified ? (verified.get(record.destination) ?? false) : null,
		canEdit,
	};
}

/** The viewer first, then by name. */
function byViewerThenName(a: MailRow, b: MailRow, viewerId: string): number {
	if (a.userId === viewerId) {
		return -1;
	}
	if (b.userId === viewerId) {
		return 1;
	}
	return (a.name || a.email).localeCompare(b.name || b.email);
}

function cloudflareFailure(error: unknown): Outcome<never> {
	if (error instanceof ForeignRuleError) {
		return { ok: false, status: 409, error: error.message };
	}
	if (error instanceof CloudflareError) {
		return { ok: false, status: 502, error: error.message };
	}
	throw error;
}

/**
 * The addresses whose account is no admin any more. They keep forwarding
 * until somebody removes them, so an owner has to see them.
 */
function formerAdmins(
	admins: AdminMailUser[],
	records: AdminMailRecord[]
): AdminMailUser[] {
	const current = new Set(admins.map((admin) => admin.id));
	return records
		.filter((record) => !current.has(record.userId))
		.map((record) => ({
			id: record.userId,
			name: "Former admin",
			email: record.destination,
		}));
}

/**
 * Owners see every admin, and every address a former admin still has; other
 * admins see their own row.
 */
export async function listMail(ctx: MailContext): Promise<MailList> {
	const { actor, client, owners, store } = ctx;
	const owner = isMailOwner(actor, owners);
	const [admins, records] = await Promise.all([
		owner
			? store.listAdmins()
			: store.findAdmin(actor.id).then((user) => (user ? [user] : [])),
		store.list(),
	]);
	const people = owner ? [...admins, ...formerAdmins(admins, records)] : admins;
	const byUser = new Map(records.map((record) => [record.userId, record]));
	const hasAddress = people.some((person) => byUser.has(person.id));
	let verified: Map<string, boolean> | null = null;
	if (hasAddress) {
		try {
			const destinations = await client.listDestinations();
			verified = new Map(
				[...destinations.values()].map((item) => [item.email, item.verified])
			);
		} catch (error) {
			if (!(error instanceof CloudflareError)) {
				throw error;
			}
		}
	}
	const cloudflareOk = verified !== null || !hasAddress;
	return {
		domain: MAIL_DOMAIN,
		isOwner: owner,
		viewerId: actor.id,
		cloudflareOk,
		rows: people
			.map((person) =>
				row(
					person,
					byUser.get(person.id),
					verified,
					canManageMail(actor, person.id, owners)
				)
			)
			.toSorted((a, b) => byViewerThenName(a, b, actor.id)),
	};
}

export async function saveMail(
	ctx: MailContext,
	targetUserId: string,
	input: { destination: unknown; handle: unknown }
): Promise<Outcome<MailRow>> {
	const { actor, client, owners, store } = ctx;
	if (!canManageMail(actor, targetUserId, owners)) {
		return {
			ok: false,
			status: 403,
			error: "You can only change your own address.",
		};
	}
	const target = await store.findAdmin(targetUserId);
	if (!target) {
		return { ok: false, status: 404, error: "That admin was not found." };
	}
	const handle = checkHandle(input.handle);
	if (!handle.ok) {
		return { ok: false, status: 400, error: handle.error };
	}
	const destination = checkDestination(input.destination);
	if (!destination.ok) {
		return { ok: false, status: 400, error: destination.error };
	}
	const holder = await store.findByHandle(handle.value);
	if (holder && holder.userId !== targetUserId) {
		return { ok: false, status: 409, error: "That handle is taken." };
	}
	const existing = await store.findByUser(targetUserId);
	const address = mailAddress(handle.value);

	let ruleId: string;
	let created = false;
	let verified: boolean;
	try {
		// A hand-made rule on the same address keeps it.
		const rules = await client.listRules();
		if (
			rules.some(
				(rule) => rule.address === address && rule.id !== existing?.ruleId
			)
		) {
			return {
				ok: false,
				status: 409,
				error: `${address} is already used by another routing rule.`,
			};
		}
		verified = (await client.addDestination(destination.value)).verified;
		const updated = existing?.ruleId
			? await client.updateRule(
					existing.ruleId,
					handle.value,
					address,
					destination.value
				)
			: false;
		if (updated && existing?.ruleId) {
			ruleId = existing.ruleId;
		} else {
			ruleId = await client.createRule(
				handle.value,
				address,
				destination.value
			);
			created = true;
		}
	} catch (error) {
		return cloudflareFailure(error);
	}

	try {
		await store.save({
			userId: targetUserId,
			handle: handle.value,
			destination: destination.value,
			ruleId,
		});
	} catch (error) {
		// Another admin took the handle in the meantime. Cloudflare goes back
		// to what is stored: a new rule goes, an updated one is put back.
		if (created) {
			await client.deleteRule(ruleId).catch(() => undefined);
		} else if (existing) {
			await client
				.updateRule(
					ruleId,
					existing.handle,
					mailAddress(existing.handle),
					existing.destination
				)
				.catch(() => undefined);
		}
		if (error instanceof HandleTakenError) {
			return { ok: false, status: 409, error: error.message };
		}
		throw error;
	}
	await store.logChange({
		action: "admin_mail.save",
		actorId: actor.id,
		targetId: targetUserId,
		handle: handle.value,
	});
	const record = {
		userId: targetUserId,
		handle: handle.value,
		destination: destination.value,
		ruleId,
	};
	return {
		ok: true,
		value: row(
			target,
			record,
			new Map([[destination.value, verified]]),
			canManageMail(actor, targetUserId, owners)
		),
	};
}

export async function removeMail(
	ctx: MailContext,
	targetUserId: string
): Promise<Outcome<null>> {
	const { actor, client, owners, store } = ctx;
	if (!canManageMail(actor, targetUserId, owners)) {
		return {
			ok: false,
			status: 403,
			error: "You can only change your own address.",
		};
	}
	const existing = await store.findByUser(targetUserId);
	if (!existing) {
		return { ok: false, status: 404, error: "There is no address to remove." };
	}
	if (existing.ruleId) {
		try {
			await client.deleteRule(existing.ruleId);
		} catch (error) {
			return cloudflareFailure(error);
		}
	}
	await store.remove(targetUserId);
	await store.logChange({
		action: "admin_mail.remove",
		actorId: actor.id,
		targetId: targetUserId,
		handle: existing.handle,
	});
	return { ok: true, value: null };
}
