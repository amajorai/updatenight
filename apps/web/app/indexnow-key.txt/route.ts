import { indexNowKeyFile } from "@/src/lib/seo/indexnow";

// The key comes from the environment of the running host, not the build.
export const dynamic = "force-dynamic";

/** The IndexNow key file; 404 while IndexNow is off. */
export function GET(): Response {
	const key = indexNowKeyFile(process.env);
	if (!key) {
		return new Response("Not Found", { status: 404 });
	}
	return new Response(key, {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"X-Robots-Tag": "noindex",
		},
	});
}
