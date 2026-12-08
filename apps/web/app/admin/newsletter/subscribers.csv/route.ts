import { adminApiRequest, refusalMessage } from "../newsletter-fetch";

/**
 * The CSV of every reader, streamed from the admin API to the browser as a
 * download. A route and not a server action because an action cannot hand
 * a file to the browser. The API checks the admin role.
 */
export async function GET(): Promise<Response> {
	const answer = await adminApiRequest("/api/admin/newsletter/subscribers.csv");
	if (!(answer.ok && answer.body)) {
		return new Response(await refusalMessage(answer), {
			status: answer.ok ? 502 : answer.status,
			headers: {
				"Content-Type": "text/plain; charset=utf-8",
				"Cache-Control": "no-store",
			},
		});
	}
	return new Response(answer.body, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition":
				answer.headers.get("content-disposition") ??
				'attachment; filename="update-night-subscribers.csv"',
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
