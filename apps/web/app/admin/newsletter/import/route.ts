import {
	adminRouteRefusal,
	declaresMoreThan,
	IMPORT_BODY_LIMIT_BYTES,
	readBodyCapped,
} from "../admin-route";
import { adminApiRequest, refusalMessage } from "../newsletter-fetch";

/**
 * Passes an uploaded subscriber list on to the admin API. A route and not a
 * server action because a server action takes at most 1 MB, and a Substack
 * export may be up to 8 MB. The list is held in memory only for the call.
 *
 * Nothing is read before the checks: the caller must be a signed-in admin,
 * and the body is refused by its declared length or cut off at the limit
 * while it is read. The API checks the admin role and the body again.
 */

function tooLarge(): Response {
	return Response.json(
		{
			error:
				"The list is too large for one upload: split it and import the parts",
		},
		{ status: 413, headers: { "Cache-Control": "no-store" } }
	);
}

export async function POST(request: Request): Promise<Response> {
	const refused = await adminRouteRefusal();
	if (refused) {
		return refused;
	}
	if (declaresMoreThan(request, IMPORT_BODY_LIMIT_BYTES)) {
		return tooLarge();
	}
	const body = await readBodyCapped(request, IMPORT_BODY_LIMIT_BYTES);
	if (body === null) {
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
