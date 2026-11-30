const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * Whether a route parameter can be a MongoDB ObjectId (24 hex digits).
 * Routes answer 404 for anything else instead of letting the cast throw.
 */
export function isObjectId(value: string): boolean {
	return OBJECT_ID.test(value);
}
