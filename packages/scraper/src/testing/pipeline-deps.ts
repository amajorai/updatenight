/**
 * Stand-ins for the dependencies of the bulk pipeline stages: a full
 * PipelineDeps with quiet defaults, a Claude pool that answers from the test
 * and records the prompts, and a model that serves fixed rows and records
 * what the stage asked and wrote. Tests only.
 */

import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import type { PipelineAi, PipelineDeps, PipelineModels } from "../bulk/deps.ts";

type Row = Record<string, unknown>;

/** The clock of a fake pipeline unless the test sets its own. */
export const PIPELINE_NOW = "2026-11-29T00:00:00Z";

export interface AskedPrompt {
	prompt: string;
	system: string;
}

type Answer = (prompt: string, system: string) => unknown;

/**
 * A Claude pool that is logged in and answers every structured query with
 * `answer` (or what `answer(prompt, system)` returns; a throw rejects the
 * query). Every prompt is recorded in `prompts`.
 */
export function fakeAi(
	answer: unknown | Answer,
	overrides: Partial<PipelineAi> = {}
) {
	const prompts: AskedPrompt[] = [];
	const queryObject = (prompt: string, system: string) => {
		prompts.push({ prompt, system });
		return Promise.resolve().then(() => ({
			object:
				typeof answer === "function"
					? (answer as Answer)(prompt, system)
					: answer,
			usage: {},
		}));
	};
	const ai: PipelineAi = {
		extractModel: "fake-extract",
		limitRetryAt: () => null,
		queryObject: queryObject as unknown as PipelineAi["queryObject"],
		requireLogin: () => undefined,
		triageModel: "fake-triage",
		...overrides,
	};
	return { ai, prompts };
}

/** A requireLogin for a machine without a Claude login. */
export function noClaudeLogin(message = "no Claude login") {
	return () => {
		throw new Error(message);
	};
}

type DepsOverrides = Omit<Partial<PipelineDeps>, "models"> & {
	models?: Partial<PipelineModels>;
};

/**
 * PipelineDeps for a stage test: connected, public URLs allowed, no brands,
 * the clock at PIPELINE_NOW, AI and fetch failing when used, and every log
 * line kept in `lines`. `overrides` replaces any of them.
 */
export function fakePipelineDeps(overrides: DepsOverrides = {}) {
	const lines: string[] = [];
	const deps: PipelineDeps = {
		ai: fakeAi(() => {
			throw new Error("fake pipeline: no AI answer in this test");
		}).ai,
		assertPublicUrl: async () => undefined,
		connect: async () => undefined,
		fetchContent: () =>
			Promise.reject(new Error("fake pipeline: no fetch in this test")),
		log: (line) => {
			lines.push(line);
		},
		now: () => new Date(PIPELINE_NOW),
		resolveBrandId: async () => undefined,
		...overrides,
		models: { ...overrides.models } as PipelineModels,
	};
	return { deps, lines };
}

/**
 * A model that answers every find with `rows` and records each filter in
 * `filters` (pass one array to share it between models), the chained
 * arguments of the last query in `query`, and each updateOne in `updates`.
 */
export function rowsModel<T extends object = Row>(
	rows: T[],
	filters: Row[] = []
) {
	const query: QueryLog = {};
	const updates: Array<{ filter: Row; update: Row }> = [];
	const model = {
		find(filter: Row) {
			filters.push(filter);
			return fakeQuery(rows, query);
		},
		updateOne(filter: Row, update: Row): Promise<unknown> {
			updates.push({ filter, update });
			return Promise.resolve();
		},
	};
	return { model, filters, query, updates };
}
