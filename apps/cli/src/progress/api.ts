import {
	PROGRESS_DRAFT_SOURCES,
	type ProgressDraft,
	type ProgressDraftProblem,
} from "@updatenight/types/progress";
import { z } from "zod";
import { type Fetcher, resolveApiBase } from "../api.ts";
import { terminalText } from "../security.ts";

const REQUEST_TIMEOUT_MS = 30_000;

const draftSchema = z.object({
	body: z.string(),
	createdAt: z.string(),
	id: z.string(),
	project: z.string().nullable(),
	source: z.enum(PROGRESS_DRAFT_SOURCES),
});
const draftResultSchema = z.object({ draft: draftSchema });
const draftListSchema = z.object({ items: z.array(draftSchema) });
const postedSchema = z.object({ postId: z.string(), postUrl: z.string() });
const errorSchema = z
	.object({
		error: z.string().optional(),
		message: z.string().optional(),
		problems: z
			.array(z.object({ code: z.string(), message: z.string() }))
			.optional(),
	})
	.passthrough();

/** The API refused the text of a draft. Nothing was saved or posted. */
export class DraftRejectedError extends Error {
	readonly problems: readonly ProgressDraftProblem[];
	constructor(problems: readonly ProgressDraftProblem[], message: string) {
		super(message);
		this.name = "DraftRejectedError";
		this.problems = problems;
	}
}

export interface PostedDraft {
	readonly postId: string;
	readonly postUrl: string;
}

/** The progress draft routes of the API, as the CLI calls them. */
export interface ProgressApi {
	approve(id: string, body?: string): Promise<PostedDraft>;
	create(body: string, project: string | null): Promise<ProgressDraft>;
	discard(id: string): Promise<void>;
	list(): Promise<ProgressDraft[]>;
}

const readJson = async (response: Response): Promise<unknown> => {
	try {
		return await response.json();
	} catch {
		return null;
	}
};

const failure = (response: Response, json: unknown): Error => {
	const parsed = errorSchema.safeParse(json);
	const data = parsed.success ? parsed.data : {};
	const message = data.message ? terminalText(data.message) : undefined;
	if (response.status === 401) {
		return new Error("Your sign-in has expired. Run un login, then try again.");
	}
	if (response.status === 422 && data.problems) {
		return new DraftRejectedError(
			data.problems as ProgressDraftProblem[],
			message ?? "The draft does not meet the post rules.",
		);
	}
	if (message) {
		return new Error(message);
	}
	if (response.status === 404) {
		return new Error("That draft is gone. It was posted or discarded already.");
	}
	if (response.status === 429) {
		return new Error("Too many requests. Try again in a little while.");
	}
	return new Error(
		`Update Night answered ${response.status} ${response.statusText}${data.error ? ` (${terminalText(data.error)})` : ""}.`,
	);
};

/** A client for /api/progress-drafts that signs every call with `token`. */
export const createProgressApi = (options: {
	readonly baseUrl?: string;
	readonly fetcher?: Fetcher;
	readonly token: string;
}): ProgressApi => {
	const baseUrl = resolveApiBase(
		options.baseUrl !== undefined
			? { UPDATENIGHT_API_URL: options.baseUrl }
			: process.env,
	);
	const fetcher = options.fetcher ?? fetch;
	const call = async <T>(
		method: string,
		path: string,
		schema: z.ZodType<T>,
		body?: unknown,
	): Promise<T> => {
		const response = await fetcher(
			new URL(`/api/progress-drafts${path}`, baseUrl),
			{
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				headers: {
					accept: "application/json",
					authorization: `Bearer ${options.token}`,
					...(body === undefined ? {} : { "content-type": "application/json" }),
				},
				method,
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			},
		);
		const json = await readJson(response);
		if (!response.ok) {
			throw failure(response, json);
		}
		return schema.parse(json);
	};
	const draftPath = (id: string) => `/${encodeURIComponent(id)}`;
	return {
		approve: (id, body) =>
			call(
				"POST",
				`${draftPath(id)}/approve`,
				postedSchema,
				body === undefined ? {} : { body },
			),
		create: async (body, project) =>
			(
				await call("POST", "", draftResultSchema, {
					body,
					project,
					source: "cli",
				})
			).draft,
		discard: async (id) => {
			await call("DELETE", draftPath(id), z.unknown());
		},
		list: async () => (await call("GET", "", draftListSchema)).items,
	};
};
