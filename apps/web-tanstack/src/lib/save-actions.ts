import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/middleware/auth";
import { createPersonalSave, updatePersonalSave, deletePersonalSave, createPersonalCollection, deletePersonalCollection, LibraryLimitError } from "@updatenight/api/personal-library";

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
            organizationId: null,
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
        if (data.action === "save") {
            try {
                const save = await createPersonalSave(context.session.user.id, { entryId: data.entryId, collectionIds: data.collectionIds ?? [] });
                return { saved: true, saveId: save._id.toString(), collectionIds: (save.collectionIds ?? []).map((value: { toString(): string }) => value.toString()) as string[] };
            } catch (error) {
                if (error instanceof LibraryLimitError) return { saved: false, saveId: null, collectionIds: [] as string[], error: error.message, upgrade: true };
                throw error;
            }
        }
        await deletePersonalSave(context.session.user.id, data.saveId ? { saveId: data.saveId } : { entryId: data.entryId });
		return { saved: false, saveId: null, collectionIds: [] as string[] };
	});

export const updateSaveCollections = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { saveId: string; collectionIds: string[] }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { ok: false };
        try {
            const save = await updatePersonalSave(context.session.user.id, data.saveId, { collectionIds: data.collectionIds });
            return { ok: Boolean(save) };
        } catch (error) { if (error instanceof LibraryLimitError) return { ok: false }; throw error; }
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
        try {
            const col = await createPersonalCollection(context.session.user.id, data.name);
            return { collection: { _id: col._id.toString(), name: col.name as string } };
        } catch (error) { if (error instanceof LibraryLimitError) return { collection: null }; throw error; }
	});

export const deleteCollection = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { collectionId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { ok: false };
        await deletePersonalCollection(context.session.user.id, data.collectionId);
		return { ok: true };
	});
