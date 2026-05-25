"use server";

export interface EntryInput {
	bodyGettingStarted: string;
	bodyKeyFeatures: string;
	bodyLimitations: string;
	bodyOverview: string;
	bodyUseCases: string;
	categories: string;
	description: string;
	docsUrl: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet: string;
	kind: "tool" | "skill" | "mcp";
	name: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	repoUrl: string;
	slug: string;
	status: "draft" | "published" | "archived";
	tagline: string;
	tags: string;
}

export interface EntryRow {
	_id: string;
	aiProcessed: boolean;
	body?: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	} | null;
	categories: string[];
	createdAt: string;
	description: string;
	docsUrl: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet: string;
	kind: string;
	name: string;
	ogImage?: string;
	pendingRequests: number;
	pricing: string;
	publishedAt: string | undefined;
	repoUrl: string;
	screenshots?: string[];
	slug: string;
	status: string;
	tagline: string;
	tags: string[];
}

export interface UpdateRequestRow {
	_id: string;
	comment?: string;
	createdAt: string;
	reasons: string[];
	status: string;
}

function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export async function fetchAdminEntries(): Promise<EntryRow[]> {
	try {
		const { connectMongo, Entry, UpdateRequest } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		const rawEntries = (await Entry.find({})
			.sort({ createdAt: -1 })
			.limit(500)
			.lean()) as unknown[];
		const entryIds = rawEntries.map((e) => (e as { _id: unknown })._id);
		const requestCounts = await UpdateRequest.aggregate([
			{ $match: { entryId: { $in: entryIds }, status: "pending" } },
			{ $group: { _id: "$entryId", count: { $sum: 1 } } },
		]);
		const countMap: Record<string, number> = {};
		for (const r of requestCounts) {
			// biome-ignore lint/suspicious/noExplicitAny: mongoose aggregate type
			countMap[(r as any)._id.toString()] = (r as any).count;
		}
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		return rawEntries.map((e: any) => ({
			_id: e._id.toString(),
			kind: e.kind,
			slug: e.slug,
			name: e.name,
			tagline: e.tagline ?? "",
			description: e.description ?? "",
			homepageUrl: e.homepageUrl ?? "",
			repoUrl: e.repoUrl ?? "",
			docsUrl: e.docsUrl ?? "",
			installSnippet: e.installSnippet ?? "",
			categories: e.categories ?? [],
			tags: e.tags ?? [],
			pricing: e.pricing ?? "unknown",
			featured: e.featured ?? false,
			aiProcessed: e.aiProcessed ?? false,
			pendingRequests: countMap[e._id.toString()] ?? 0,
			ogImage: e.ogImage,
			screenshots: (e.screenshots ?? []) as string[],
			body: e.body ?? null,
			status: e.status,
			createdAt: e.createdAt.toISOString(),
			publishedAt: e.publishedAt?.toISOString(),
		}));
	} catch {
		return [];
	}
}

export async function createEntryAction(
	data: EntryInput
): Promise<{ ok: boolean; id?: string; error?: string }> {
	try {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		const slug = data.slug.trim() || slugify(data.name);
		const entry = await Entry.create({
			kind: data.kind,
			name: data.name.trim(),
			slug,
			tagline: data.tagline.trim(),
			description: data.description.trim(),
			homepageUrl: data.homepageUrl.trim(),
			repoUrl: data.repoUrl.trim() || undefined,
			docsUrl: data.docsUrl.trim() || undefined,
			installSnippet: data.installSnippet.trim() || undefined,
			categories: data.categories
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
			tags: data.tags
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
			pricing: data.pricing,
			featured: data.featured,
			status: data.status,
			body:
				data.bodyOverview ||
				data.bodyUseCases ||
				data.bodyKeyFeatures ||
				data.bodyLimitations ||
				data.bodyGettingStarted
					? {
							overview: data.bodyOverview.trim() || undefined,
							useCases: data.bodyUseCases.trim() || undefined,
							keyFeatures: data.bodyKeyFeatures
								? data.bodyKeyFeatures
										.split("\n")
										.map((s) => s.trim())
										.filter(Boolean)
								: [],
							limitations: data.bodyLimitations.trim() || undefined,
							gettingStarted: data.bodyGettingStarted.trim() || undefined,
						}
					: undefined,
		});
		return { ok: true, id: entry._id.toString() };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error creating entry",
		};
	}
}

function splitComma(value: string): string[] {
	return value
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
}

function splitLines(value: string): string[] {
	return value
		.split("\n")
		.map((s) => s.trim())
		.filter(Boolean);
}

function buildBodyPatch(
	data: Partial<EntryInput>
): Record<string, unknown> | null {
	const hasBody =
		data.bodyOverview !== undefined ||
		data.bodyUseCases !== undefined ||
		data.bodyKeyFeatures !== undefined ||
		data.bodyLimitations !== undefined ||
		data.bodyGettingStarted !== undefined;
	if (!hasBody) {
		return null;
	}
	return {
		overview: data.bodyOverview?.trim() || undefined,
		useCases: data.bodyUseCases?.trim() || undefined,
		keyFeatures: data.bodyKeyFeatures ? splitLines(data.bodyKeyFeatures) : [],
		limitations: data.bodyLimitations?.trim() || undefined,
		gettingStarted: data.bodyGettingStarted?.trim() || undefined,
	};
}

function buildEntryPatch(data: Partial<EntryInput>): Record<string, unknown> {
	const patch: Record<string, unknown> = {};
	if (data.kind !== undefined) {
		patch.kind = data.kind;
	}
	if (data.name !== undefined) {
		patch.name = data.name.trim();
	}
	if (data.slug !== undefined) {
		patch.slug = data.slug.trim() || slugify(data.name ?? "");
	}
	if (data.tagline !== undefined) {
		patch.tagline = data.tagline.trim();
	}
	if (data.description !== undefined) {
		patch.description = data.description.trim();
	}
	if (data.homepageUrl !== undefined) {
		patch.homepageUrl = data.homepageUrl.trim();
	}
	if (data.repoUrl !== undefined) {
		patch.repoUrl = data.repoUrl.trim() || undefined;
	}
	if (data.docsUrl !== undefined) {
		patch.docsUrl = data.docsUrl.trim() || undefined;
	}
	if (data.installSnippet !== undefined) {
		patch.installSnippet = data.installSnippet.trim() || undefined;
	}
	if (data.categories !== undefined) {
		patch.categories = splitComma(data.categories);
	}
	if (data.tags !== undefined) {
		patch.tags = splitComma(data.tags);
	}
	if (data.pricing !== undefined) {
		patch.pricing = data.pricing;
	}
	if (data.featured !== undefined) {
		patch.featured = data.featured;
	}
	if (data.status !== undefined) {
		patch.status = data.status;
	}
	const body = buildBodyPatch(data);
	if (body) {
		patch.body = body;
	}
	return patch;
}

export async function updateEntryAction(
	id: string,
	data: Partial<EntryInput>
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		const patch = buildEntryPatch(data);
		await Entry.findByIdAndUpdate(id, { $set: patch });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error updating entry",
		};
	}
}

export async function archiveEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		await Entry.findByIdAndUpdate(id, { $set: { status: "archived" } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error archiving entry",
		};
	}
}

export async function publishEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		await Entry.findByIdAndUpdate(id, {
			$set: { status: "published", publishedAt: new Date() },
		});
		const { processEntryById } = await import("@updatenight/ai");
		// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
		processEntryById(id).catch(() => {});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error publishing entry",
		};
	}
}

export async function bulkPublishEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		await Entry.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "published", publishedAt: new Date() } }
		);
		const { processEntryById } = await import("@updatenight/ai");
		for (const id of ids) {
			// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
			processEntryById(id).catch(() => {});
		}
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk publish failed",
		};
	}
}

export async function bulkArchiveEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		await Entry.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "archived" } }
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk archive failed",
		};
	}
}

export async function hardDeleteEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry, Save, Sponsorship, News } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		const entry = await Entry.findById(id);
		if (!entry) {
			return { ok: false, error: "Not found" };
		}
		await Promise.all([
			Entry.findByIdAndDelete(id),
			Save.deleteMany({ entryId: id }),
			Sponsorship.deleteMany({ entryId: id }),
			News.updateMany({ entries: id }, { $pull: { entries: id } }),
		]);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error ? err.message : "Unknown error deleting entry",
		};
	}
}

export async function bulkHardDeleteEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, Entry, Save, Sponsorship, News } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		await Promise.all([
			Entry.deleteMany({ _id: { $in: ids } }),
			Save.deleteMany({ entryId: { $in: ids } }),
			Sponsorship.deleteMany({ entryId: { $in: ids } }),
			News.updateMany(
				{ entries: { $in: ids } },
				{ $pull: { entries: { $in: ids } } }
			),
		]);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}

export async function processEntryAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { processEntryById } = await import("@updatenight/ai");
		// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget — LLM call is long-running
		processEntryById(id).catch(() => {});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Process failed",
		};
	}
}

export async function bulkProcessEntriesAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { processEntryById } = await import("@updatenight/ai");
		for (const id of ids) {
			// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
			processEntryById(id).catch(() => {});
		}
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk process failed",
		};
	}
}

export async function fetchEntryUpdateRequestsAction(
	entryId: string
): Promise<UpdateRequestRow[]> {
	try {
		const { connectMongo, UpdateRequest } = await import("@updatenight/db");
		await connectMongo();
		const requests = (await UpdateRequest.find({ entryId })
			.sort({ createdAt: -1 })
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			.lean()) as any[];
		return requests.map(
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(r: any): UpdateRequestRow => ({
				_id: r._id.toString(),
				reasons: r.reasons ?? [],
				comment: r.comment ?? "",
				status: r.status,
				createdAt: r.createdAt.toISOString(),
			})
		);
	} catch {
		return [];
	}
}

export async function resolveUpdateRequestAction(
	id: string,
	status: "resolved" | "dismissed"
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, UpdateRequest } = await import("@updatenight/db");
		await connectMongo();
		await UpdateRequest.findByIdAndUpdate(id, { $set: { status } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to update request",
		};
	}
}
