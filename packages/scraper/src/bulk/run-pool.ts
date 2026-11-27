/**
 * Runs `work` over `items` with at most `concurrency` in flight. When one
 * call throws an error `isFatal` accepts (a subscription limit), no new
 * work starts, in-flight work finishes, and the error is rethrown.
 */
export async function runPool<T>(
	items: readonly T[],
	concurrency: number,
	work: (item: T, index: number) => Promise<void>,
	isFatal: (error: unknown) => boolean
): Promise<void> {
	let next = 0;
	let fatal: unknown = null;
	const lanes = Math.max(1, Math.min(concurrency, items.length));

	async function lane(): Promise<void> {
		while (fatal === null && next < items.length) {
			const index = next++;
			const item = items[index] as T;
			try {
				await work(item, index);
			} catch (error) {
				if (isFatal(error)) {
					fatal ??= error;
					return;
				}
				throw error;
			}
		}
	}

	await Promise.all(Array.from({ length: lanes }, lane));
	if (fatal !== null) {
		throw fatal;
	}
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		chunks.push(items.slice(i, i + size));
	}
	return chunks;
}
