// A made-up picture of any size, for the other sites of the feature tests.

import { crc32, deflateSync } from "node:zlib";

const chunk = (name, data) => {
	const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
};

/** A PNG in one color that gets darker downwards, with a light frame. */
export function picture(width, height, [red, green, blue] = [90, 140, 220]) {
	const rows = Buffer.alloc((width * 3 + 1) * height);
	const edge = Math.max(2, Math.round(Math.min(width, height) / 40));
	for (let y = 0; y < height; y += 1) {
		const start = y * (width * 3 + 1);
		const shade = 1 - (y / height) * 0.6;
		for (let x = 0; x < width; x += 1) {
			const framed =
				Math.min(x, y, width - 1 - x, height - 1 - y) < edge ? 235 : 0;
			const at = start + 1 + x * 3;
			rows[at] = framed || red * shade;
			rows[at + 1] = framed || green * shade;
			rows[at + 2] = framed || blue * shade;
		}
	}
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 2, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", head),
		chunk("IDAT", deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

export const pictureAnswer = (...how) =>
	new Response(picture(...how), {
		headers: { "cache-control": "max-age=3600", "content-type": "image/png" },
	});
