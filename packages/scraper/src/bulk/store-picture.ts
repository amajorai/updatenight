import type { NewsImageDeps } from "./news-image.ts";
import type { ReadyImage } from "./news-image-prepare.ts";

/** Stores a checked picture and answers the public address of the copy. */
export async function storePicture(
	deps: Pick<NewsImageDeps, "upload">,
	name: string,
	ready: ReadyImage
): Promise<string> {
	const stored = await deps.upload(
		ready.bytes,
		`${name}.${ready.ext}`,
		ready.contentType
	);
	if (!stored?.startsWith("https://")) {
		throw new Error(
			"Image storage is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and an https R2_PUBLIC_URL"
		);
	}
	return stored;
}
