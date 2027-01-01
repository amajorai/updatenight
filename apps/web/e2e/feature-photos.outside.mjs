// The storage behind the photos of posts (#232), made up: a bucket that keeps
// files in memory, and the address that shows them. No real bucket is used.

import path from "node:path";

export const BUCKET = "post-photos";
export const PHOTOS = "https://photos.updatenight.example";
const STORE = "https://storage.updatenight.example";

/** The test turns `down` on to see what a refused upload looks like. */
export const storage = { down: false, files: new Map() };

export const keep = (key, bytes, type = "image/png") =>
	storage.files.set(key, { bytes, type });

async function bucket(request) {
	if (storage.down) {
		return new Response("", { status: 503 });
	}
	const key = new URL(request.url).pathname.slice(1);
	const from = request.headers.get("x-copy-from");
	if (from) {
		storage.files.set(key, storage.files.get(from));
	} else if (request.method === "PUT") {
		keep(
			key,
			Buffer.from(await request.arrayBuffer()),
			request.headers.get("content-type")
		);
	} else {
		storage.files.delete(key);
	}
	return new Response("");
}

function shown(request) {
	const file = storage.files.get(new URL(request.url).pathname.slice(1));
	return file
		? new Response(file.bytes, { headers: { "content-type": file.type } })
		: new Response("Not found", { status: 404 });
}

export const answers = {
	[new URL(STORE).hostname]: bucket,
	[new URL(PHOTOS).hostname]: shown,
};

// The storage client of the API uses its own connection, not `fetch`. In the
// API its requests for this bucket are made with `fetch`, which goes here.
if (globalThis.Bun) {
	const api = path.join(import.meta.dirname, "../../../packages/api/src/lib");
	const { S3Client } = await import(
		globalThis.Bun.resolveSync("@aws-sdk/client-s3", api)
	);
	const { send } = S3Client.prototype;
	S3Client.prototype.send = async function (command, ...rest) {
		const { Body, Bucket, ContentType, CopySource, Key } = command.input;
		if (Bucket !== BUCKET) {
			return send.call(this, command, ...rest);
		}
		const answer = await fetch(`${STORE}/${Key}`, {
			body: Body,
			headers: {
				...(ContentType && { "content-type": ContentType }),
				...(CopySource && {
					"x-copy-from": CopySource.slice(Bucket.length + 1),
				}),
			},
			method: Body || CopySource ? "PUT" : "DELETE",
		});
		if (!answer.ok) {
			throw new Error(`the made-up storage answered ${answer.status}`);
		}
		return {};
	};
}
