// A referral store that lives in memory, with the same guarantees as the one
// on MongoDB: one code per user, one referral per referred user, one referral
// per order, and state changes that only one caller can win. The tests of the
// referral rules run against it, so they need no database.

import type {
	DeviceSignal,
	ReferralCodeRecord,
	ReferralRecord,
	ReferralStore,
	ReferralUser,
} from "./referrals.ts";

export interface MemoryReferralStore extends ReferralStore {
	readonly codes: ReferralCodeRecord[];
	readonly referrals: ReferralRecord[];
	/** Sign-ins per user id, newest data the tests want to see. */
	readonly signals: Map<string, { at: Date; signal: DeviceSignal }[]>;
	readonly users: Map<string, ReferralUser>;
}

export function memoryReferralStore(
	users: ReferralUser[] = []
): MemoryReferralStore {
	const codes: ReferralCodeRecord[] = [];
	const referrals: ReferralRecord[] = [];
	const signals = new Map<string, { at: Date; signal: DeviceSignal }[]>();
	const userMap = new Map<string, ReferralUser>(
		users.map((user) => [user.id, { ...user }])
	);
	let nextId = 1;

	return {
		codes,
		referrals,
		signals,
		users: userMap,
		countCapUse(referrerUserId, window) {
			return Promise.resolve(
				referrals.filter(
					(row) =>
						row.referrerUserId === referrerUserId &&
						row.id !== window.excludeId &&
						(row.status === "qualified" || row.status === "rewarded") &&
						row.qualifiedAt !== undefined &&
						row.qualifiedAt.getTime() > window.after.getTime() &&
						row.qualifiedAt.getTime() <= window.upTo.getTime()
				).length
			);
		},
		findCodeByCode(code) {
			return Promise.resolve(codes.find((row) => row.code === code) ?? null);
		},
		findCodeByUser(userId) {
			return Promise.resolve(
				codes.find((row) => row.userId === userId) ?? null
			);
		},
		findReferralById(id) {
			const row = referrals.find((item) => item.id === id);
			return Promise.resolve(row ? { ...row } : null);
		},
		findReferralByOrder(orderId) {
			const row = referrals.find((item) => item.orderId === orderId);
			return Promise.resolve(row ? { ...row } : null);
		},
		findReferralByReferred(userId) {
			const row = referrals.find((item) => item.referredUserId === userId);
			return Promise.resolve(row ? { ...row } : null);
		},
		findUser(userId) {
			const user = userMap.get(userId);
			return Promise.resolve(user ? { ...user } : null);
		},
		insertCode(record) {
			const taken = codes.some(
				(row) => row.userId === record.userId || row.code === record.code
			);
			if (!taken) {
				codes.push({ ...record });
			}
			return Promise.resolve(!taken);
		},
		insertReferral(record) {
			const taken = referrals.some(
				(row) => row.referredUserId === record.referredUserId
			);
			if (!taken) {
				referrals.push({ ...record, id: `referral-${nextId++}` });
			}
			return Promise.resolve(!taken);
		},
		listReferrals(filter, limit) {
			const before = filter.qualifiedBefore?.getTime();
			const rows = referrals.filter(
				(row) =>
					(!filter.referrerUserId ||
						row.referrerUserId === filter.referrerUserId) &&
					(!filter.status || row.status === filter.status) &&
					(before === undefined ||
						(row.qualifiedAt !== undefined &&
							row.qualifiedAt.getTime() <= before))
			);
			return Promise.resolve(
				rows
					.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
					.slice(0, limit)
					.map((row) => ({ ...row }))
			);
		},
		recentDeviceSignals(userId, since) {
			return Promise.resolve(
				(signals.get(userId) ?? [])
					.filter((entry) => entry.at.getTime() >= since.getTime())
					.map((entry) => entry.signal)
			);
		},
		setReferredBy(userId, value) {
			const user = userMap.get(userId);
			if (user && user.referredBy === undefined) {
				user.referredBy = value;
			}
			return Promise.resolve();
		},
		transition(id, from, patch) {
			const row = referrals.find((item) => item.id === id);
			if (!(row && from.includes(row.status))) {
				return Promise.resolve(null);
			}
			const orderTaken =
				patch.orderId !== undefined &&
				referrals.some(
					(item) => item.id !== id && item.orderId === patch.orderId
				);
			if (orderTaken) {
				return Promise.resolve(null);
			}
			row.status = patch.status;
			if (patch.orderId !== undefined) {
				row.orderId = patch.orderId;
			}
			if (patch.qualifiedAt !== undefined) {
				row.qualifiedAt = patch.qualifiedAt;
			}
			if (patch.rejectedReason !== undefined) {
				row.rejectedReason = patch.rejectedReason;
			}
			if (patch.rewardedAt === null) {
				row.rewardedAt = undefined;
			} else if (patch.rewardedAt !== undefined) {
				row.rewardedAt = patch.rewardedAt;
			}
			return Promise.resolve({ ...row });
		},
	};
}
