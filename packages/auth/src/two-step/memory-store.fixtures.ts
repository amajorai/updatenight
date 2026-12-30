import {
	MAX_WRONG_CODES,
	WRONG_CODE_PAUSE_MS,
} from "@updatenight/config/two-step";
import type { TwoStepViewer } from "./gate.ts";
import type { NewProof, PolicyRecord, TwoStepStore } from "./store.ts";

// A two-step store in memory, for the tests of the rules and of the API.

export interface MemoryTwoStep {
	audits: Parameters<TwoStepStore["audit"]>[0][];
	forgotten: string[];
	passkeys: Map<string, number>;
	policy: PolicyRecord | null;
	proofs: Map<string, NewProof>;
	recoveryCodes: Map<string, string[]>;
	resets: string[];
	store: TwoStepStore;
	tries: Map<string, { failures: number; lockedUntil: Date | null }>;
	usedCodes: Set<string>;
}

export function memoryTwoStep(): MemoryTwoStep {
	const memory: Omit<MemoryTwoStep, "store"> = {
		audits: [],
		forgotten: [],
		passkeys: new Map(),
		policy: null,
		proofs: new Map(),
		recoveryCodes: new Map(),
		resets: [],
		tries: new Map(),
		usedCodes: new Set(),
	};
	const store: TwoStepStore = {
		audit: (entry) => {
			memory.audits.push(entry);
			return Promise.resolve();
		},
		countPasskeys: (userId) =>
			Promise.resolve(memory.passkeys.get(userId) ?? 0),
		countRecoveryCodes: (userId) =>
			Promise.resolve(memory.recoveryCodes.get(userId)?.length ?? 0),
		forgetMethods: (userId) => {
			memory.forgotten.push(userId);
			return Promise.resolve();
		},
		grantPass: (sessionId, pass) => {
			const proof = memory.proofs.get(sessionId);
			if (proof) {
				proof.pass = pass;
			}
			return Promise.resolve();
		},
		passTry: (userId, codeHash) => {
			if (codeHash && memory.usedCodes.has(codeHash)) {
				return Promise.resolve(false);
			}
			if (codeHash) {
				memory.usedCodes.add(codeHash);
			}
			memory.tries.delete(userId);
			return Promise.resolve(true);
		},
		policy: () => Promise.resolve(memory.policy),
		proof: (sessionId) => Promise.resolve(memory.proofs.get(sessionId) ?? null),
		removePolicy: () => {
			memory.policy = null;
			return Promise.resolve();
		},
		reset: (userId) => {
			memory.resets.push(userId);
			return Promise.resolve();
		},
		savePolicy: (policy) => {
			memory.policy = policy;
			return Promise.resolve();
		},
		saveProof: (proof) => {
			memory.proofs.set(proof.sessionId, proof);
			return Promise.resolve();
		},
		saveRecoveryCodes: (userId, hashes) => {
			memory.recoveryCodes.set(userId, hashes);
			return Promise.resolve();
		},
		takeTry: (userId, now) => {
			const row = memory.tries.get(userId);
			if (row?.lockedUntil && row.lockedUntil > now) {
				return Promise.resolve(row.lockedUntil);
			}
			const failures = row && !row.lockedUntil ? row.failures + 1 : 1;
			memory.tries.set(userId, {
				failures,
				lockedUntil:
					failures >= MAX_WRONG_CODES
						? new Date(now.getTime() + WRONG_CODE_PAUSE_MS)
						: null,
			});
			return Promise.resolve(null);
		},
		spendPass: (sessionId, action, now) => {
			const proof = memory.proofs.get(sessionId);
			if (!(proof?.pass?.action === action && proof.pass.expiresAt > now)) {
				return Promise.resolve(false);
			}
			proof.pass = null;
			return Promise.resolve(true);
		},
		spendRecoveryCode: (userId, hash) => {
			const codes = memory.recoveryCodes.get(userId) ?? [];
			memory.recoveryCodes.set(
				userId,
				codes.filter((code) => code !== hash)
			);
			return Promise.resolve(codes.includes(hash));
		},
		spendCode: (userId, codeHash) => {
			memory.usedCodes.add(codeHash);
			memory.tries.delete(userId);
			return Promise.resolve();
		},
	};
	return Object.assign(memory, { store });
}

export function viewer(over: Partial<TwoStepViewer> = {}): TwoStepViewer {
	return {
		id: "admin-1",
		role: "admin",
		session: { createdAt: null, id: "session-1" },
		twoFactorEnabled: false,
		...over,
	};
}
