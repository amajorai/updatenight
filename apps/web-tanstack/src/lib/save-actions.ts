import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/middleware/auth";

export const fetchSaveStatus = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator((data: { entryId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { saved: false, saveId: null, collectionIds: [] as string[] };
		const { connectMongo, Save } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const save = (await Save.findOne({
			userId: context.session.user.id,
			entryId: data.entryId,
		}).lean()) as any;
		return {
			saved: !!save,
			saveId: save?._id?.toString() ?? null,
			collectionIds: (save?.collectionIds ?? []).map((id: { toString(): string }) => id.toString()) as string[],
		};
	});

export const toggleSave = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(
		(data: {
			entryId: string;
			action: "save" | "unsave";
			saveId?: string;
			collectionIds?: string[];
		}) => data,
	)
	.handler(async ({ data, context }) => {
		if (!context.session) return { saved: false, saveId: null, collectionIds: [] as string[] };
		const { connectMongo, Save } = await import("@updatenight/db");
		await connectMongo();
		if (data.action === "save") {
			try {
				const save = await Save.create({
					userId: context.session.user.id,
					entryId: data.entryId,
					collectionIds: data.collectionIds ?? [],
				});
				return {
					saved: true,
					saveId: save._id.toString(),
					collectionIds: (save.collectionIds ?? []).map((id: { toString(): string }) => id.toString()) as string[],
				};
			} catch {
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				const existing = (await Save.findOne({
					userId: context.session.user.id,
					entryId: data.entryId,
				}).lean()) as any;
				return {
					saved: true,
					saveId: existing?._id?.toString() ?? null,
					collectionIds: (existing?.collectionIds ?? []).map((id: { toString(): string }) => id.toString()) as string[],
				};
			}
		}
		if (data.saveId) {
			await Save.findByIdAndDelete(data.saveId);
		} else {
			await Save.findOneAndDelete({
				userId: context.session.user.id,
				entryId: data.entryId,
			});
		}
		return { saved: false, saveId: null, collectionIds: [] as string[] };
	});

export const updateSaveCollections = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { saveId: string; collectionIds: string[] }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { ok: false };
		const { connectMongo, Save } = await import("@updatenight/db");
		await connectMongo();
		await Save.findOneAndUpdate(
			{ _id: data.saveId, userId: context.session.user.id },
			{ collectionIds: data.collectionIds },
		);
		return { ok: true };
	});

export const listCollections = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		if (!context.session) return { collections: [] as { _id: string; name: string }[] };
		const { connectMongo, Collection } = await import("@updatenight/db");
		await connectMongo();
		const cols = await Collection.find({ userId: context.session.user.id })
			.sort({ createdAt: -1 })
			.lean();
		return {
			collections: (cols as any[]).map((c) => ({
				_id: c._id.toString(),
				name: c.name as string,
			})),
		};
	});

export const createCollection = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { name: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { collection: null };
		const { connectMongo, Collection } = await import("@updatenight/db");
		await connectMongo();
		const col = await Collection.create({
			userId: context.session.user.id,
			name: data.name.trim().slice(0, 100),
		});
		return {
			collection: { _id: col._id.toString(), name: col.name as string },
		};
	});

export const deleteCollection = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { collectionId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { ok: false };
		const { connectMongo, Collection, Save } = await import("@updatenight/db");
		await connectMongo();
		await Collection.findOneAndDelete({
			_id: data.collectionId,
			userId: context.session.user.id,
		});
		await Save.updateMany(
			{ userId: context.session.user.id },
			{ $pull: { collectionIds: data.collectionId } },
		);
		return { ok: true };
	});
