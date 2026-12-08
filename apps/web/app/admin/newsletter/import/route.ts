import { adminApiRequest, refusalMessage } from "../newsletter-fetch";

/**
 * Passes an uploaded subscriber list on to the admin API. A route and not a
 * server action because a server action takes at most 1 MB, and a Substack
 * export may be up to 8 MB. The API checks the admin role and the body.
 */

/** 8 MB of CSV, as JSON with some room for escapes. */
const MAX_BODY_BYTES = 12 * 1024 * 1024;

function tooLarge(): Response {
	return Response.json(
		{ error: "The file is larger than 8 MB: split it and import the parts" },
		{ status: 413 }
	);
}

export async function POST(request: Request): Promise<Response> {
	const declared = Number(request.headers.get("content-length") ?? "0");
	if (declared > MAX_BODY_BYTES) {
		return tooLarge();
	}
	const body = await request.text();
	if (body.length > MAX_BODY_BYTES) {
		return tooLarge();
	}
	const answer = await adminApiRequest("/api/admin/newsletter/import", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body,
	});
	if (!answer.ok) {
		return Response.json(
			{ error: await refusalMessage(answer) },
			{ status: answer.status }
		);
	}
	return Response.json(await answer.json(), {
		headers: { "Cache-Control": "no-store" },
	});
}
