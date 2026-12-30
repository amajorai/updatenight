/**
 * The storage key of a stored picture, or null. A profile picture and a logo
 * can be set to any address through the account API, so only a key inside the
 * folder of their owner may ever be deleted.
 */
export function ownImageKey(
	url: string | null | undefined,
	publicUrl: string,
	folder: string
): string | null {
	const prefix = `${publicUrl}/`;
	if (!url?.startsWith(prefix)) {
		return null;
	}
	const key = url.slice(prefix.length);
	return key.startsWith(`${folder}/`) ? key : null;
}
