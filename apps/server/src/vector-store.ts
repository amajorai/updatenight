type EnvSource = Record<string, string | undefined>;

/**
 * Prepares the vector store of semantic search at server start, only when
 * POSTGRES_URL is set. Without it the pg driver falls back to its default
 * (127.0.0.1:5432) and would create an extension and two tables in whatever
 * Postgres answers there. Search answers by keyword without the store.
 * Resolves true when the store was prepared, never rejects.
 */
export async function startVectorStore(
	source: EnvSource,
	bootstrap: () => Promise<void>,
	onError: (error: unknown) => void = console.error
): Promise<boolean> {
	if (!source.POSTGRES_URL?.trim()) {
		return false;
	}
	try {
		await bootstrap();
		return true;
	} catch (error) {
		onError(error);
		return false;
	}
}
