// Seals a secret (the Treg sign-in of the admin Socials page) before it is
// stored, and opens it again. AES-256-GCM with a key derived by HKDF from a
// server setting (TREG_TOKEN_ENCRYPTION_KEY), so the database alone never
// holds a usable secret. The key is always passed in; nothing falls back to
// another setting.

import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** The shortest key the box accepts. */
export const MIN_SECRET_KEY_LENGTH = 32;

/** Thrown when a sealed value cannot be opened with the key given. */
export class SecretBoxError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SecretBoxError";
	}
}

function deriveKey(secret: string, purpose: string): Buffer {
	if (secret.length < MIN_SECRET_KEY_LENGTH) {
		throw new SecretBoxError(
			`The key must be at least ${MIN_SECRET_KEY_LENGTH} characters.`
		);
	}
	return Buffer.from(
		hkdfSync("sha256", secret, "updatenight-secret-box", purpose, 32)
	);
}

/** Seals `plain`; the answer is `v1:<iv>:<tag>:<ciphertext>` in base64url. */
export function sealSecret(
	plain: string,
	secret: string,
	purpose = "treg-token"
): string {
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv("aes-256-gcm", deriveKey(secret, purpose), iv);
	const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return [VERSION, iv, tag, body]
		.map((part) =>
			typeof part === "string" ? part : part.toString("base64url")
		)
		.join(":");
}

/** Opens a value sealed by sealSecret; throws SecretBoxError when it cannot. */
export function openSecret(
	sealed: string,
	secret: string,
	purpose = "treg-token"
): string {
	const parts = sealed.split(":");
	if (parts.length !== 4 || parts[0] !== VERSION) {
		throw new SecretBoxError("The stored secret is not in a known format.");
	}
	const [, ivText, tagText, bodyText] = parts as [
		string,
		string,
		string,
		string,
	];
	const iv = Buffer.from(ivText, "base64url");
	const tag = Buffer.from(tagText, "base64url");
	if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
		throw new SecretBoxError("The stored secret is not in a known format.");
	}
	try {
		const decipher = createDecipheriv(
			"aes-256-gcm",
			deriveKey(secret, purpose),
			iv
		);
		decipher.setAuthTag(tag);
		return Buffer.concat([
			decipher.update(Buffer.from(bodyText, "base64url")),
			decipher.final(),
		]).toString("utf8");
	} catch (error) {
		if (error instanceof SecretBoxError) {
			throw error;
		}
		throw new SecretBoxError("The stored secret does not open with this key.");
	}
}

/** A hint of a secret that is safe to show: its last 4 characters at most. */
export function maskSecret(secret: string): string {
	const clean = secret.trim();
	return clean.length > 8 ? `••••${clean.slice(-4)}` : "••••";
}
