const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * Whether a string can be a MongoDB ObjectId (24 hex digits, either case).
 * Routes answer 404 for anything else instead of letting the cast throw, and
 * stores refuse it as input.
 */
export function isObjectId(value: string): boolean {
	return OBJECT_ID.test(value);
}
