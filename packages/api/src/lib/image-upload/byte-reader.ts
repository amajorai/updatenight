/** Small readers over the bytes of a picture file, shared by the formats. */

/** The bytes from `at` as letters, one per byte. */
export function lettersAt(
	bytes: Uint8Array,
	at: number,
	length: number
): string {
	return String.fromCharCode(...bytes.subarray(at, at + length));
}

/** The number in `length` bytes, highest byte first. */
export function bigEndian(
	bytes: Uint8Array,
	at: number,
	length: number
): number {
	let value = 0;
	for (let index = 0; index < length; index += 1) {
		value = value * 256 + (bytes[at + index] ?? 0);
	}
	return value;
}

/** The number in `length` bytes, lowest byte first. */
export function littleEndian(
	bytes: Uint8Array,
	at: number,
	length: number
): number {
	let value = 0;
	for (let index = length - 1; index >= 0; index -= 1) {
		value = value * 256 + (bytes[at + index] ?? 0);
	}
	return value;
}

/** One file made of the given pieces. */
export function joinBytes(
	parts: readonly Uint8Array[]
): Uint8Array<ArrayBuffer> {
	const joined = new Uint8Array(
		parts.reduce((total, part) => total + part.length, 0)
	);
	let at = 0;
	for (const part of parts) {
		joined.set(part, at);
		at += part.length;
	}
	return joined;
}

/** A picture rebuilt from only the parts that draw it. */
export interface CleanPicture {
	bytes: Uint8Array<ArrayBuffer>;
	height: number;
	width: number;
}
