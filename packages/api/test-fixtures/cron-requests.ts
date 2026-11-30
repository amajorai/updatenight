// How the cron route tests call a job: a POST that carries the shared cron
// credential in x-cron-secret when `secret` is given.

interface Requestable {
	request(path: string, init: RequestInit): Response | Promise<Response>;
}

export function cronPost(
	route: Requestable,
	path: string,
	secret?: string | null
) {
	return route.request(path, {
		method: "POST",
		headers: secret ? { "x-cron-secret": secret } : {},
	});
}
