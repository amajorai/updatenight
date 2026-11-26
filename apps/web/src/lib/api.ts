const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(`${SERVER_URL}${path}`, {
		credentials: "include",
		...init,
	});
	if (!res.ok) {
		throw new Error(`API error ${res.status}: ${path}`);
	}
	return res.json() as T;
}

export async function apiGet<T>(path: string): Promise<T> {
	return await apiFetch<T>(path);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
	return await apiFetch<T>(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
	return await apiFetch<T>(path, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
	return await apiFetch<T>(path, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

export async function apiDelete<T = { ok: boolean }>(path: string): Promise<T> {
	return await apiFetch<T>(path, { method: "DELETE" });
}
