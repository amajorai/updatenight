/**
 * Trimmed text cut to `max` characters with "..." added when cut; undefined
 * when nothing is left after trimming.
 */
export function clipText(
	value: string | undefined,
	max: number
): string | undefined {
	const trimmed = value?.trim();
	if (!trimmed) {
		return;
	}
	return trimmed.length > max ? `${trimmed.slice(0, max)}...` : trimmed;
}
