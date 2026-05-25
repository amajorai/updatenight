"use server";

export interface NewsRow {
	_id: string;
	aiProcessed: boolean;
	createdAt: string;
	postedAt: string;
	sourceKind?: string;
	sourceName: string;
	sourceUrl: string;
	status: string;
	summary: string;
	title: string;
	topics: string[];
}

export interface NewsInput {
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	status: "draft" | "published";
	summary: string;
	title: string;
	topics: string;
}

export async function fetchAdminNews(): Promise<NewsRow[]> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		const rawNews = (await News.find({})
			.sort({ postedAt: -1 })
			.limit(500)
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			.lean()) as any[];
		return rawNews.map(
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(n: any): NewsRow => ({
				_id: n._id.toString(),
				title: n.title ?? "",
				summary: n.summary ?? "",
				sourceUrl: n.sourceUrl ?? "",
				sourceName: n.sourceName ?? "",
				postedAt: n.postedAt ? new Date(n.postedAt).toISOString() : "",
				topics: n.topics ?? [],
				status: n.status ?? "draft",
				aiProcessed: n.aiProcessed ?? false,
				sourceKind: n.source?.kind,
				createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : "",
			})
		);
	} catch {
		return [];
	}
}

export async function createNewsAction(
	data: NewsInput
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.create({
			title: data.title.trim(),
			summary: data.summary.trim(),
			sourceUrl: data.sourceUrl.trim(),
			sourceName: data.sourceName.trim(),
			postedAt: new Date(data.postedAt),
			ingestedAt: new Date(),
			topics: data.topics
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
			status: data.status,
			source: { kind: "manual" },
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to create",
		};
	}
}

export async function updateNewsAction(
	id: string,
	data: Partial<NewsInput>
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		const patch: Record<string, unknown> = {};
		if (data.title !== undefined) {
			patch.title = data.title.trim();
		}
		if (data.summary !== undefined) {
			patch.summary = data.summary.trim();
		}
		if (data.sourceUrl !== undefined) {
			patch.sourceUrl = data.sourceUrl.trim();
		}
		if (data.sourceName !== undefined) {
			patch.sourceName = data.sourceName.trim();
		}
		if (data.postedAt !== undefined) {
			patch.postedAt = new Date(data.postedAt);
		}
		if (data.topics !== undefined) {
			patch.topics = data.topics
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
		}
		if (data.status !== undefined) {
			patch.status = data.status;
		}
		await News.findByIdAndUpdate(id, { $set: patch });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to update",
		};
	}
}

export async function publishNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.findByIdAndUpdate(id, { $set: { status: "published" } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to publish",
		};
	}
}

export async function unpublishNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.findByIdAndUpdate(id, { $set: { status: "draft" } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to unpublish",
		};
	}
}

export async function deleteNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.findByIdAndDelete(id);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to delete",
		};
	}
}

export async function bulkDeleteNewsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.deleteMany({ _id: { $in: ids } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to delete",
		};
	}
}

export async function bulkPublishNewsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "published" } }
		);
		return { ok: true };
	} catch (err) {
		return { ok: false, error: err instanceof Error ? err.message : "Failed" };
	}
}

export async function processNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { processNewsById } = await import("@updatenight/ai");
		// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget — LLM call is long-running
		processNewsById(id).catch(() => {});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Process failed",
		};
	}
}

export async function bulkProcessNewsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { processNewsById } = await import("@updatenight/ai");
		for (const id of ids) {
			// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
			processNewsById(id).catch(() => {});
		}
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Process failed",
		};
	}
}
