import { errorText, type PipelineDeps } from "./deps.ts";
import type { Row } from "./extract-entry.ts";
import { slugify } from "./extract-rules.ts";

function slugSuffix(value: string): string {
	let hash = 5381;
	for (let i = 0; i < value.length; i++) {
		hash = (hash * 33 + value.charCodeAt(i)) % 2_147_483_647;
	}
	return hash.toString(36).slice(0, 6);
}

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === 11_000;
}

export async function createEntry(
	deps: PipelineDeps,
	fields: Record<string, unknown>
): Promise<Row> {
	const { Entry } = deps.models;
	const base = slugify(String(fields.name)) || "entry";
	const candidates = [
		base,
		`${base}-${slugSuffix(String(fields.homepageUrl))}`,
		`${base}-${slugSuffix(`${fields.homepageUrl}${Date.now()}`)}`,
	];
	let lastError: unknown;
	for (const slug of candidates) {
		try {
			return await Entry.create({
				...fields,
				slug,
				...(fields.kind === "component" ? { componentSlug: slug } : {}),
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			lastError = error;
		}
	}
	throw lastError;
}

export async function upgradeEntry(
	deps: PipelineDeps,
	id: string,
	fields: Record<string, unknown>
): Promise<void> {
	const { Entry } = deps.models;
	const slug = slugify(String(fields.name));
	try {
		await Entry.updateOne(
			{ _id: id },
			{ $set: { ...fields, ...(slug ? { slug } : {}) } }
		);
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		await Entry.updateOne({ _id: id }, { $set: fields });
	}
}

export async function markSkipped(
	deps: PipelineDeps,
	row: Row,
	reason: string
): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				"triage.type": "skip",
				"triage.skipReason": reason,
				processed: true,
				attempts: 0,
			},
			$unset: { lastError: "" },
		}
	);
}

export async function markExtracted(
	deps: PipelineDeps,
	row: Row,
	entryId: string,
	kind: { kind: string; correction?: string }
): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				entryId,
				processed: true,
				attempts: 0,
				"triage.kind": kind.kind,
				...(kind.correction
					? { "triage.kindCorrection": kind.correction }
					: {}),
			},
			$unset: { lastError: "" },
		}
	);
}

/** Calls the search indexing seam; a failure there never fails the item. */
export async function notifyWritten(
	deps: PipelineDeps,
	entryId: string,
	fields: Record<string, unknown>
): Promise<void> {
	if (!deps.onEntryWritten) {
		return;
	}
	await deps
		.onEntryWritten({
			_id: entryId,
			kind: String(fields.kind),
			name: String(fields.name),
			tagline: String(fields.tagline ?? ""),
			description: String(fields.description ?? ""),
			categories: fields.categories as string[],
			tags: fields.tags as string[],
		})
		.catch((error) =>
			deps.log(`extract: onEntryWritten failed: ${errorText(error)}`)
		);
}

/** The extractor found an article: hand the row to the news stage. */
export async function moveToNews(deps: PipelineDeps, row: Row): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				"triage.type": "news",
				"triage.kindCorrection": "extract found an article, not a product",
				attempts: 0,
			},
			$unset: { "triage.kind": "", lastError: "" },
		}
	);
}

export async function linkEntry(deps: PipelineDeps, row: Row, entryId: string) {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: { entryId, processed: true, attempts: 0 },
			$unset: { lastError: "" },
		}
	);
}
