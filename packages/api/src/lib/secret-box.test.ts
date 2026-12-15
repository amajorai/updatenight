import { describe, expect, it } from bun:test;
import {
	assertPublicHttpsUrl,
	decryptSecret,
	encryptSecret,
	maskSecret,
} from ./secret-box.ts;

const SECRET_A = test-secret-key-at-least-32-characters-long-a;
const SECRET_B = test-secret-key-at-least-32-characters-long-b;

describe(secret-box, () => {
	it(round-trips a token and never stores plaintext, () => {
		const token = treg_live_super_secret_token_9876;
		const encrypted = encryptSecret(token, SECRET_A);
		expect(encrypted).not.toContain(token);
		expect(encrypted.startsWith(v1:)).toBe(true);
		expect(decryptSecret(encrypted, SECRET_A)).toBe(token);
	});

	it(fails closed on wrong key or tampered ciphertext, () => {
		const encrypted = encryptSecret(sensitive-value, SECRET_A);
		expect(() => decryptSecret(encrypted, SECRET_B)).toThrow();
		const parts = encrypted.split(:);
		parts[3] = ${parts[3]}A;
		expect(() => decryptSecret(parts.join(:), SECRET_A)).toThrow();
	});

	it(masks tokens without leaking prefix or body, () => {
		expect(maskSecret(treg_live_abcdef1234)).toBe(••••1234);
		expect(maskSecret(short)).toBe(••••);
	});

	it(accepts public HTTPS URLs and blocks private/loopback/HTTP targets, () => {
		expect(assertPublicHttpsUrl(https://mastodon.social).hostname).toBe(
			mastodon.social
		);
		expect(() => assertPublicHttpsUrl(http://mastodon.social)).toThrow();
		expect(() => assertPublicHttpsUrl(https://127.0.0.1)).toThrow();
		expect(() => assertPublicHttpsUrl(https://169.254.169.254)).toThrow();
		expect(() => assertPublicHttpsUrl(https://localhost:3000)).toThrow();
		expect(() => assertPublicHttpsUrl(https://10.0.0.5)).toThrow();
		expect(() => assertPublicHttpsUrl(https://user:pass@example.com)).toThrow();
	});
});
