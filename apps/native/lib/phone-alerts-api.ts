import type { AlertType, MyPhoneAlerts } from "@updatenight/types/alerts";

import { apiFetch, BASE, jsonOrThrow } from "@/lib/api";

const PHONE_ALERTS = `${BASE}/api/alerts/phone`;

/** The member's phone alerts; null while the server sends none. */
export async function getPhoneAlerts(): Promise<MyPhoneAlerts | null> {
	const res = await apiFetch(`${PHONE_ALERTS}/me`);
	return res.status === 404 ? null : jsonOrThrow<MyPhoneAlerts>(res);
}

export async function savePhoneAlertType(
	type: AlertType,
	on: boolean,
): Promise<MyPhoneAlerts> {
	const res = await apiFetch(`${PHONE_ALERTS}/types`, {
		method: "PUT",
		body: JSON.stringify({ types: { [type]: on } }),
	});
	return jsonOrThrow<MyPhoneAlerts>(res);
}

export async function registerPhone(
	token: string,
	platform: "android" | "ios",
): Promise<void> {
	const res = await apiFetch(`${PHONE_ALERTS}/devices`, {
		method: "POST",
		body: JSON.stringify({ platform, token }),
	});
	await jsonOrThrow<MyPhoneAlerts>(res);
}

export async function unregisterPhone(token: string): Promise<void> {
	const res = await apiFetch(`${PHONE_ALERTS}/devices`, {
		method: "DELETE",
		body: JSON.stringify({ token }),
	});
	if (!res.ok) {
		await jsonOrThrow(res);
	}
}
