export interface CollectionUpdateResult {
	collectionIds: string[];
	error: boolean;
}

export async function persistCollectionUpdate({
	previous,
	next,
	update,
}: {
	previous: string[];
	next: string[];
	update: (collectionIds: string[]) => Promise<{ ok: boolean }>;
}): Promise<CollectionUpdateResult> {
	try {
		const result = await update(next);
		return result.ok
			? { collectionIds: next, error: false }
			: { collectionIds: previous, error: true };
	} catch {
		return { collectionIds: previous, error: true };
	}
}
