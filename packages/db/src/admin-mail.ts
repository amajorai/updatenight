// Storage of the admin mail addresses. The rules of the feature (who may
// change what, handle checks, the Cloudflare calls) live in the API package
// and work on this small interface, so they are tested without a database.
// `mongoAdminMailStore` is the store the running server uses;
// `memoryAdminMailStore` (admin-mail-memory-store.ts) is the one tests use.

import mongoose from "mongoose";
import { isDuplicateKeyError } from "./duplicate-key.ts";
import { AdminMailAddress } from "./models/admin-mail-address.model.ts";
import { AuditLog } from "./models/audit-log.model.ts";
import { User } from "./models/auth.model.ts";
import { isObjectId } from "./object-id.ts";

export interface AdminMailRecord {
	destination: string;
	handle: string;
	/** The id of the Cloudflare rule this feature created for the address. */
	ruleId?: string;
	userId: string;
}

export interface AdminMailUser {
	email: string;
	id: string;
	name: string;
}

export interface AdminMailChange {
	action: "admin_mail.remove" | "admin_mail.save";
	actorId: string;
	handle: string;
	targetId: string;
}

/** Thrown by `save` when another admin already holds the handle. */
export class HandleTakenError extends Error {
	constructor() {
		super("That handle is taken.");
		this.name = "HandleTakenError";
	}
}

export interface AdminMailStore {
	/** The account, when it exists and has the admin role. */
	findAdmin(userId: string): Promise<AdminMailUser | null>;
	findByHandle(handle: string): Promise<AdminMailRecord | null>;
	findByUser(userId: string): Promise<AdminMailRecord | null>;
	list(): Promise<AdminMailRecord[]>;
	/** Every account with the admin role. */
	listAdmins(): Promise<AdminMailUser[]>;
	/** Writes in the audit log who changed which address. */
	logChange(change: AdminMailChange): Promise<void>;
	remove(userId: string): Promise<void>;
	/**
	 * Creates or replaces the address of `record.userId`. Throws
	 * HandleTakenError when another admin holds the handle.
	 */
	save(record: AdminMailRecord): Promise<void>;
}

async function connected(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	await connectMongo();
}

interface StoredAddress {
	destination: string;
	handle: string;
	ruleId?: string | null;
	userId: string;
}

function toRecord(row: StoredAddress | null): AdminMailRecord | null {
	if (!row) {
		return null;
	}
	return {
		userId: String(row.userId),
		handle: row.handle,
		destination: row.destination,
		...(row.ruleId ? { ruleId: row.ruleId } : {}),
	};
}

interface StoredUser {
	_id: unknown;
	email?: string;
	name?: string;
}

function toUser(row: StoredUser | null): AdminMailUser | null {
	if (!row?.email) {
		return null;
	}
	return { id: String(row._id), email: row.email, name: row.name ?? "" };
}

const ADMIN_LIMIT = 200;

/** The admin mail store on MongoDB. */
export function mongoAdminMailStore(): AdminMailStore {
	return {
		async listAdmins() {
			await connected();
			// The role is written by the auth package and is not in the schema.
			const rows = await User.collection
				.find({ role: "admin" }, { projection: { _id: 1, email: 1, name: 1 } })
				.sort({ createdAt: 1 })
				.limit(ADMIN_LIMIT)
				.toArray();
			return rows
				.map((row) => toUser(row as StoredUser))
				.filter((user): user is AdminMailUser => user !== null);
		},
		async findAdmin(userId) {
			if (!isObjectId(userId)) {
				return null;
			}
			await connected();
			const row = await User.collection.findOne(
				{ _id: new mongoose.Types.ObjectId(userId), role: "admin" },
				{ projection: { _id: 1, email: 1, name: 1 } }
			);
			return toUser(row as StoredUser | null);
		},
		async findByHandle(handle) {
			await connected();
			const row = await AdminMailAddress.findOne({
				handle,
			}).lean<StoredAddress | null>();
			return toRecord(row);
		},
		async findByUser(userId) {
			await connected();
			const row = await AdminMailAddress.findOne({
				userId,
			}).lean<StoredAddress | null>();
			return toRecord(row);
		},
		async list() {
			await connected();
			const rows = await AdminMailAddress.find({})
				.limit(ADMIN_LIMIT)
				.lean<StoredAddress[]>();
			return rows
				.map((row) => toRecord(row))
				.filter((row): row is AdminMailRecord => row !== null);
		},
		async logChange(change) {
			await connected();
			await AuditLog.create({
				actorId: change.actorId,
				action: change.action,
				targetId: change.targetId,
				meta: { handle: change.handle },
			});
		},
		async remove(userId) {
			await connected();
			await AdminMailAddress.deleteOne({ userId });
		},
		async save(record) {
			await connected();
			try {
				await AdminMailAddress.updateOne(
					{ userId: record.userId },
					{
						$set: {
							handle: record.handle,
							destination: record.destination,
							...(record.ruleId ? { ruleId: record.ruleId } : {}),
						},
						...(record.ruleId ? {} : { $unset: { ruleId: 1 } }),
					},
					{ upsert: true }
				);
			} catch (error) {
				if (isDuplicateKeyError(error)) {
					throw new HandleTakenError();
				}
				throw error;
			}
		},
	};
}
