// The six digits an authenticator app shows for a secret (RFC 6238).

import { createHmac } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIOD_MS = 30_000;
/** A code with less time left than this could end on its way. */
const SPARE_MS = 12_000;

function bytesOf(secret) {
	const bits = [...secret.replaceAll("=", "").toUpperCase()]
		.map((letter) => ALPHABET.indexOf(letter).toString(2).padStart(5, "0"))
		.join("");
	return Buffer.from(
		(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
	);
}

function codeAt(secret, step) {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(step));
	const hash = createHmac("sha1", bytesOf(secret)).update(counter).digest();
	const at = hash[hash.length - 1] % 16;
	const number = hash.readUInt32BE(at) % 2 ** 31;
	return String(number % 1_000_000).padStart(6, "0");
}

export const secretOf = (address) =>
	new URL(address).searchParams.get("secret");

let lastStep = 0;

/** A code that was not used before and still works for a while. */
export async function freshCode(secret) {
	for (;;) {
		const now = Date.now();
		const step = Math.floor(now / PERIOD_MS);
		const left = (step + 1) * PERIOD_MS - now;
		if (step > lastStep && left > SPARE_MS) {
			lastStep = step;
			return codeAt(secret, step);
		}
		await new Promise((resolve) => setTimeout(resolve, left + 500));
	}
}

/** Six digits that are not the code of now, before or after. */
export function wrongCode(secret) {
	const step = Math.floor(Date.now() / PERIOD_MS);
	const right = [-1, 0, 1, 2].map((more) => codeAt(secret, step + more));
	return ["111111", "222222", "333333", "444444", "555555"].find(
		(code) => !right.includes(code),
	);
}
