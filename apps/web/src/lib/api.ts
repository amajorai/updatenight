import { ApiError, OfflineError } from "./api-error";
import { isBrowserOffline, isOfflineNow } from "./offline/online";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

/** HTTP status of an answer that has no body, such as a done DELETE. */
const NO_CONTENT = 204;

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const method = (init?.method ?? "GET").toUpperCase();
	// A change can not be sent without a network. A GET still goes out: the
	// service worker may have a stored answer for it. Only the browser's own
	// signal stops a change before it is tried, so a short failure of other
	// requests never blocks one that would have worked.
	if (method !== "GET" && isBrowserOffline()) {
		throw new OfflineError(path);
	}
	let res: Response;
	try {
		res = await fetch(`${SERVER_URL}${path}`, {
			credentials: "include",
			...init,
		});
	} catch (error) {
		if (isOfflineNow()) {
			throw new OfflineError(path);
		}
		throw error;
	}
	if (!res.ok) {
		throw new ApiError(res.status, path);
	}
	if (res.status === NO_CONTENT) {
		return undefined as T;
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

/**
 * Sends one file as a multipart form under `field`. The browser writes the
 * Content-Type itself, with the boundary the form needs.
 */
export async function apiUpload<T>(
	path: string,
	field: string,
	file: Blob
): Promise<T> {
	const form = new FormData();
	form.append(field, file);
	return await apiFetch<T>(path, { method: "POST", body: form });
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
