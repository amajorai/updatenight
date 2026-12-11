// An admin mail store that lives in memory, with the same guarantees as the
// one on MongoDB: one address per admin and one admin per handle. The tests
// of the admin mail rules run against it, so they need no database.

import {
	type AdminMailChange,
	type AdminMailRecord,
	type AdminMailStore,
	type AdminMailUser,
	HandleTakenError,
} from "./admin-mail.ts";

export interface MemoryAdminMailStore extends AdminMailStore {
	readonly changes: AdminMailChange[];
	readonly records: AdminMailRecord[];
}

export function memoryAdminMailStore(
	admins: AdminMailUser[] = [],
	records: AdminMailRecord[] = []
): MemoryAdminMailStore {
	const rows = records.map((row) => ({ ...row }));
	const changes: AdminMailChange[] = [];
	const copy = (row: AdminMailRecord | undefined) => (row ? { ...row } : null);

	return {
		changes,
		records: rows,
		listAdmins() {
			return Promise.resolve(admins.map((admin) => ({ ...admin })));
		},
		findAdmin(userId) {
			const admin = admins.find((item) => item.id === userId);
			return Promise.resolve(admin ? { ...admin } : null);
		},
		findByHandle(handle) {
			return Promise.resolve(copy(rows.find((row) => row.handle === handle)));
		},
		findByUser(userId) {
			return Promise.resolve(copy(rows.find((row) => row.userId === userId)));
		},
		list() {
			return Promise.resolve(rows.map((row) => ({ ...row })));
		},
		logChange(change) {
			changes.push({ ...change });
			return Promise.resolve();
		},
		remove(userId) {
			const at = rows.findIndex((row) => row.userId === userId);
			if (at >= 0) {
				rows.splice(at, 1);
			}
			return Promise.resolve();
		},
		save(record) {
			if (
				rows.some(
					(row) => row.handle === record.handle && row.userId !== record.userId
				)
			) {
				return Promise.reject(new HandleTakenError());
			}
			const next = { ...record };
			const at = rows.findIndex((row) => row.userId === record.userId);
			if (at >= 0) {
				rows[at] = next;
			} else {
				rows.push(next);
			}
			return Promise.resolve();
		},
	};
}
