import {
	CopyObjectCommand,
	DeleteObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";

/** The R2 settings the storage helpers read from the server env. */
export interface R2Env {
	R2_ACCESS_KEY_ID?: string;
	R2_ACCOUNT_ID?: string;
	R2_BUCKET?: string;
	R2_PUBLIC_URL?: string;
	R2_SECRET_ACCESS_KEY?: string;
}

/** A client bound to the configured bucket. */
export interface R2Bucket {
	bucket: string;
	client: S3Client;
}

/** A bucket whose objects are served from a public URL. */
export interface PublicR2Bucket extends R2Bucket {
	publicUrl: string;
}

/** The image types every upload route accepts. */
export const IMAGE_UPLOAD_TYPES = [
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/gif",
];

/**
 * A client for the R2 bucket, or null when the account, the keys or the
 * bucket name are missing.
 */
export function openR2Bucket(env: R2Env): R2Bucket | null {
	if (
		!(
			env.R2_ACCOUNT_ID &&
			env.R2_ACCESS_KEY_ID &&
			env.R2_SECRET_ACCESS_KEY &&
			env.R2_BUCKET
		)
	) {
		return null;
	}
	return {
		bucket: env.R2_BUCKET,
		client: new S3Client({
			region: "auto",
			endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
			credentials: {
				accessKeyId: env.R2_ACCESS_KEY_ID,
				secretAccessKey: env.R2_SECRET_ACCESS_KEY,
			},
		}),
	};
}

/** Like openR2Bucket, but also null when the public URL is missing. */
export function openPublicR2Bucket(env: R2Env): PublicR2Bucket | null {
	if (!env.R2_PUBLIC_URL) {
		return null;
	}
	const bucket = openR2Bucket(env);
	return bucket ? { ...bucket, publicUrl: env.R2_PUBLIC_URL } : null;
}

/** Messages a route returns when an uploaded image is refused. */
export interface ImageUploadRules {
	maxBytes: number;
	tooLarge: string;
	wrongType: string;
}

/**
 * The image file in the given form field, or the error message to send
 * with a 400 when it is missing, of the wrong type or too large.
 */
export function readImageUpload(
	formData: FormData,
	field: string,
	rules: ImageUploadRules
): { file: File } | { error: string } {
	const file = formData.get(field);
	if (!(file instanceof File)) {
		return { error: "No file provided" };
	}
	if (!IMAGE_UPLOAD_TYPES.includes(file.type)) {
		return { error: rules.wrongType };
	}
	if (file.size > rules.maxBytes) {
		return { error: rules.tooLarge };
	}
	return { file };
}

/** A new random storage key for an image in the given folder. */
export function newImageKey(folder: string, file: File): string {
	const ext = file.type.split("/")[1].replace("jpeg", "jpg");
	return `${folder}/${crypto.randomUUID()}.${ext}`;
}

/**
 * Stores the file under the key. Returns false when the provider refuses;
 * only the error name is logged, because the provider text can name the
 * account or the bucket.
 */
export async function putR2File(
	bucket: R2Bucket,
	key: string,
	file: File,
	logLabel: string
): Promise<boolean> {
	const bytes = await file.arrayBuffer();
	try {
		await bucket.client.send(
			new PutObjectCommand({
				Bucket: bucket.bucket,
				Key: key,
				Body: new Uint8Array(bytes),
				ContentType: file.type,
			})
		);
		return true;
	} catch (err) {
		console.error(
			`${logLabel} failed:`,
			err instanceof Error ? err.name : "unknown"
		);
		return false;
	}
}

/**
 * Copies one object inside the bucket, with its type. False when there is no
 * object under `from`; throws on any other failure.
 */
export async function copyR2Object(
	bucket: R2Bucket,
	from: string,
	to: string
): Promise<boolean> {
	try {
		await bucket.client.send(
			new CopyObjectCommand({
				Bucket: bucket.bucket,
				CopySource: encodeURI(`${bucket.bucket}/${from}`),
				Key: to,
			})
		);
		return true;
	} catch (error) {
		if (error instanceof Error && error.name === "NoSuchKey") {
			return false;
		}
		throw error;
	}
}

/** Deletes one object. Fine when it is gone already; throws on a failure. */
export async function deleteR2Object(
	bucket: R2Bucket,
	key: string
): Promise<void> {
	await bucket.client.send(
		new DeleteObjectCommand({ Bucket: bucket.bucket, Key: key })
	);
}

/** Deletes one object; a failure is not fatal and is ignored. */
export async function deleteR2ObjectQuietly(
	bucket: R2Bucket,
	key: string
): Promise<void> {
	try {
		await deleteR2Object(bucket, key);
	} catch {
		// non-fatal
	}
}
