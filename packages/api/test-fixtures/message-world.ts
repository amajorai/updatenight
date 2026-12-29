import { type Doc, matchesFilter } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "./memory-model.ts";
import type { Viewer } from "./test-app.ts";

// The people and the database of the direct message tests. Ada, Bob and Cleo
// have public profiles; Bob follows Cleo and nobody else. The collections
// with a unique index refuse a second row with the same key, like MongoDB.

export const ADA = "ada-user";
export const BOB = "bob-user";
export const CLEO = "cleo-user";

const HOUR_MS = 3_600_000;

export const signedIn = (id: string): Viewer => ({
	email: `${id}@example.test`,
	id,
	role: "user",
});

/** A client id: a uuid made from a number. */
export const clientIdOf = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function collection(unique: string[] = [], defaults: Doc = {}) {
	const rows: Doc[] = [];
	const model = memoryModel(rows, defaults);
	return {
		...model,
		create: (doc: Doc) => {
			const taken =
				unique.length > 0 &&
				rows.some((row) => unique.every((key) => row[key] === doc[key]));
			return taken
				? Promise.reject(
						Object.assign(new Error("duplicate"), { code: 11_000 })
					)
				: model.create(doc);
		},
		deleteMany: (filter: unknown) => {
			const kept = rows.filter((row) => !matchesFilter(row, filter));
			const deletedCount = rows.length - kept.length;
			rows.splice(0, rows.length, ...kept);
			return Promise.resolve({ deletedCount });
		},
	};
}

/** The messages: each one a second after the one before, all in the past. */
function messageCollection() {
	const model = collection(["senderId", "clientId"], { deletedFor: [] });
	let last = Date.now() - HOUR_MS;
	return {
		...model,
		create: (doc: Doc) => {
			last += 1000;
			return model.create({ createdAt: new Date(last), ...doc });
		},
	};
}

const account = (id: string, name: string) => ({
	_id: id,
	emailVerified: true,
	image: null,
	name: `${name} Account`,
});

const profile = (userId: string, handle: string, displayName: string) => ({
	displayName,
	handle,
	isPublic: true,
	userId,
});

export function messageWorld() {
	const db = {
		Brand: collection(),
		BuilderProfile: collection(),
		connectMongo: () => Promise.resolve(),
		DirectConversation: collection(["pairKey"], {
			clearedAt: {},
			hiddenFor: [],
			lastMessageId: null,
			readAt: {},
			unreadFor: [],
		}),
		DirectMessage: messageCollection(),
		Follow: collection(),
		MessageSettings: collection(),
		Report: collection(),
		User: collection(),
		UserBlock: collection([], { createdAt: new Date() }),
	};
	const reset = () => {
		for (const model of Object.values(db)) {
			if ("rows" in model) {
				model.rows.length = 0;
			}
		}
		db.User.rows.push(
			account(ADA, "Ada"),
			account(BOB, "Bob"),
			account(CLEO, "Cleo")
		);
		db.BuilderProfile.rows.push(
			profile(ADA, "ada", "Ada"),
			profile(BOB, "bob", "Bob"),
			profile(CLEO, "cleo", "Cleo")
		);
		db.Follow.rows.push({
			followerId: BOB,
			targetId: CLEO,
			targetKind: "person",
		});
	};
	const userRow = (id: string) =>
		db.User.rows.find((row) => row._id === id) as Doc;
	return { db, reset, userRow };
}
