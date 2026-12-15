import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from  node:crypto;
import { isIP } from node:net;

const VERSION = v1;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const HKDF_SALT = Buffer.from(updatenight-secret-box-salt-v1);
const HKDF_INFO = Buffer.from(updatenight-secret-box-aes-256-gcm);

const IPV4_PRIVATE_PATTERNS = [
	/^10\./,
	/^127\./,
	/^0\./,
	/^169\.254\./,
	/^192\.168\./,
	/^172\.(1[6-9]|2\d|3[0-1])\./,
	/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

function deriveKey(masterSecret: string): Buffer {
	const trimmed = masterSecret.trim();
	if (trimmed.length < 16) {
		throw new Error(Encryption secret is missing or too short.);
	}
	return Buffer.from(
		hkdfSync(sha256, Buffer.from(trimmed, utf8), HKDF_SALT, HKDF_INFO, KEY_BYTES)
	);
}

/** Reads the active encryption master key from env settings. */
export function resolveEncryptionSecret(
	source: Record<string, string | undefined> = process.env
): string {
	const key =
		source.TREG_TOKEN_ENCRYPTION_KEY?.trim() ||
		source.BETTER_AUTH_SECRET?.trim() ||
		";
	if (key.length < 16) {
		throw new Error(Encryption secret is not configured on this server.);
	}
	return key;
}

/**
 * Encrypts a UTF-8 secret with AES-256-GCM. Output format:
 * 1:<iv-b64url>:<tag-b64url>:<ciphertext-b64url>
 */
export function encryptSecret(plaintext: string, masterSecret: string): string {
	if (!plaintext) {
		throw new Error(Cannot encrypt an empty secret.);
	}
	const key = deriveKey(masterSecret);
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv(aes-256-gcm, key, iv);
	const ciphertext = Buffer.concat([
		cipher.update(plaintext, utf8),
		cipher.final(),
	]);
	const tag = cipher.getAuthTag();
	return [
		VERSION,
		iv.toString(base64url),
		tag.toString(base64url),
		ciphertext.toString(base64url),
	].join(:);
}

/** Decrypts a ciphertext produced by ncryptSecret. Fails closed on tamper. */
export function decryptSecret(payload: string, masterSecret: string): string {
	const parts = payload.split(:);
	if (parts.length !== 4 || parts[0] !== VERSION) {
		throw new Error(Unsupported secret payload format.);
	}
	const [, ivB64, tagB64, dataB64] = parts;
	if (!(ivB64 && tagB64 && dataB64)) {
		throw new Error(Malformed secret payload.);
	}
	const key = deriveKey(masterSecret);
	const decipher = createDecipheriv(
		aes-256-gcm,
		key,
		Buffer.from(ivB64, base64url)
	);
	decipher.setAuthTag(Buffer.from(tagB64, base64url));
	const plain = Buffer.concat([
		decipher.update(Buffer.from(dataB64, base64url)),
		decipher.final(),
	]);
	return plain.toString(utf8);
}

/** Safe display hint for a secret: keeps at most the last 4 chars, never the secret. */
export function maskSecret(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed.length <= 8) {
		return ••••;
	}
	return ••••;
}

function isPrivateHost(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, ");
	if (
		host === localhost ||
		host.endsWith(.localhost) ||
		host.endsWith(.local) ||
		host.endsWith(.internal) ||
		host === metadata.google.internal
	) {
		return true;
	}
	const ipVersion = isIP(host);
	if (ipVersion === 4) {
		return IPV4_PRIVATE_PATTERNS.some((pattern) => pattern.test(host));
	}
	if (ipVersion === 6) {
		return (
			host === ::1 ||
			host === :: ||
			host.startsWith(fc) ||
			host.startsWith(fd) ||
			host.startsWith(fe80) ||
			host.startsWith(::ffff:127.) ||
			host.startsWith(::ffff:10.) ||
			host.startsWith(::ffff:192.168.) ||
			host.startsWith(::ffff:169.254.)
		);
	}
	return false;
}

/**
 * Validates that a user- or config-supplied URL is a public HTTPS origin
 * without credentials or private/loopback network targets (SSRF guard).
 */
export function assertPublicHttpsUrl(rawUrl: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl.trim());
	} catch {
		throw new Error(Enter a valid HTTPS URL.);
	}
	if (parsed.protocol !== https:) {
		throw new Error(URL must use HTTPS.);
	}
	if (parsed.username || parsed.password) {
		throw new Error(URL must not include credentials.);
	}
	if (!parsed.hostname || isPrivateHost(parsed.hostname)) {
		throw new Error(URL host is not allowed.);
	}
	return parsed;
}
