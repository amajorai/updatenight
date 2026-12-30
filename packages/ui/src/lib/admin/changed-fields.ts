// An edit form knows the values it was opened with. A save sends only what
// the admin changed since then, so a form that was open for a while does not
// put back what somebody else saved in the meantime.

/** The names of the fields that differ between two versions of a form. */
export function changedKeys<T extends object>(
	before: T,
	after: T
): (keyof T)[] {
	return (Object.keys(after) as (keyof T)[]).filter(
		(key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])
	);
}

/** Only the named fields of `source`. */
export function pickFields<T extends object>(
	source: T,
	keys: readonly (keyof T)[]
): Partial<T> {
	const picked: Partial<T> = {};
	for (const key of keys) {
		picked[key] = source[key];
	}
	return picked;
}

/** The fields of `after` that differ from `before` (empty when none does). */
export function changedFields<T extends object>(
	before: T,
	after: T
): Partial<T> {
	return pickFields(after, changedKeys(before, after));
}

/**
 * Sends the changed fields of an edit form with `update`. A form nobody
 * changed is saved without a request.
 */
export function sendChanges<T extends object, Result>(
	before: T,
	after: T,
	update: (patch: Partial<T>) => Promise<Result>
): Promise<Result | { ok: true }> {
	const patch = changedFields(before, after);
	return Object.keys(patch).length > 0
		? update(patch)
		: Promise.resolve({ ok: true } as const);
}
