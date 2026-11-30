const HUES = [72, 351.9, 320.6, 276, 202.9, 152.9, 122.8] as const;

/** Same rule as the directory monograms: one accent hue per name. */
export function hueForName(name: string): number {
	let h = 0;
	for (const c of name) {
		// Same as `>>> 0`: keep the hash an unsigned 32-bit number.
		h = (h * 31 + c.charCodeAt(0)) % 4_294_967_296;
	}
	return HUES[h % HUES.length] ?? HUES[0];
}
