import { REQUEST_ID_HEADER } from "@updatenight/config/request-id";
import { apiBase } from "./api-base";
import { ApiError, OfflineError } from "./api-error";
import { isBrowserOffline, isOfflineNow } from "./offline/online";
import { noteAction } from "./sign-up-events";
import { noteRequestId, noteResponse } from "./trace/request-ids";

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
		res = await fetch(`${apiBase()}${path}`, {
			credentials: "include",
			...init,
		});
	} catch (error) {
		if (isOfflineNow()) {
			throw new OfflineError(path);
		}
		throw error;
	}
	const requestId = noteResponse(res);
	if (!res.ok) {
		// The API says why; a proxy in front of it may answer with a page.
		const body: unknown = await res.json().catch(() => undefined);
		throw new ApiError(res.status, path, body, requestId);
	}
	noteAction(method, path);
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
 * Sends one file as a multipart form under `field`, telling `onProgress` how
 * much has gone up (0 to 1). XMLHttpRequest rather than fetch, because fetch
 * has no upload progress. Same credentials, offline rule and errors as the
 * calls above; the browser writes the multipart Content-Type itself.
 */
export function apiUpload<T>(
	path: string,
	field: string,
	file: Blob,
	onProgress?: (fraction: number) => void
): Promise<T> {
	if (isBrowserOffline()) {
		return Promise.reject(new OfflineError(path));
	}
	const form = new FormData();
	form.append(field, file);
	return new Promise<T>((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open("POST", `${apiBase()}${path}`);
		request.withCredentials = true;
		request.responseType = "json";
		request.upload.addEventListener("progress", (event) => {
			if (event.lengthComputable && event.total > 0) {
				onProgress?.(event.loaded / event.total);
			}
		});
		request.addEventListener("load", () => {
			const requestId = noteRequestId(
				request.getResponseHeader(REQUEST_ID_HEADER)
			);
			if (request.status >= 200 && request.status < 300) {
				resolve(request.response as T);
			} else {
				reject(new ApiError(request.status, path, undefined, requestId));
			}
		});
		request.addEventListener("error", () => {
			reject(
				isOfflineNow()
					? new OfflineError(path)
					: new TypeError(`Network error: ${path}`)
			);
		});
		request.send(form);
	});
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
	return await apiFetch<T>(path, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

/** Browsers refuse a request that outlives its page above 64 KB. */
const KEEPALIVE_MAX_BYTES = 60_000;

/** `outlivesPage` also finishes the call when the page is closed meanwhile. */
export async function apiPut<T>(
	path: string,
	body?: unknown,
	{ outlivesPage = false }: { outlivesPage?: boolean } = {}
): Promise<T> {
	const text = body === undefined ? undefined : JSON.stringify(body);
	return await apiFetch<T>(path, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: text,
		keepalive:
			outlivesPage &&
			new TextEncoder().encode(text).length <= KEEPALIVE_MAX_BYTES,
	});
}

export async function apiDelete<T = { ok: boolean }>(path: string): Promise<T> {
	return await apiFetch<T>(path, { method: "DELETE" });
}
