import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { PUSH_SETUP, type PushSetup } from "@/lib/notifications";
import { registerPhone, unregisterPhone } from "@/lib/phone-alerts-api";
import {
	PUSH_CHANNEL_ID,
	PUSH_DEVICE_KEY,
	type PushDevice,
	parsePushDevice,
} from "@/lib/push";

/** Signing out does not wait longer than this for the server. */
const SIGN_OUT_WAIT_MS = 5000;

async function readDevice(): Promise<PushDevice | null> {
	return parsePushDevice(await SecureStore.getItemAsync(PUSH_DEVICE_KEY));
}

async function register(setup: PushSetup, userId: string): Promise<void> {
	const { data: token } = await setup.notifications.getExpoPushTokenAsync({
		projectId: setup.projectId,
	});
	const before = await readDevice();
	// Kept before the server knows it, so there is always a token to take back.
	await SecureStore.setItemAsync(
		PUSH_DEVICE_KEY,
		JSON.stringify({ token, userId } satisfies PushDevice),
	);
	await registerPhone(token, Platform.OS === "ios" ? "ios" : "android");
	if (before && before.token !== token) {
		await unregisterPhone(before.token);
	}
}

/** Is this phone set to get alerts for this account? */
export async function phoneAlertsOn(userId: string): Promise<boolean> {
	return (await readDevice())?.userId === userId;
}

/**
 * Turns alerts on for this phone. Called from a tap only: this is where the
 * phone asks for permission. "blocked" when the answer is no.
 */
export async function turnOnPhoneAlerts(
	userId: string,
): Promise<"blocked" | "on"> {
	if (!PUSH_SETUP) {
		return "blocked";
	}
	const { notifications } = PUSH_SETUP;
	if (Platform.OS === "android") {
		// Android 13 asks for permission only once the app has a channel.
		await notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
			importance: notifications.AndroidImportance.DEFAULT,
			name: "Alerts",
		});
	}
	let permission = await notifications.getPermissionsAsync();
	if (!permission.granted && permission.canAskAgain) {
		permission = await notifications.requestPermissionsAsync();
	}
	if (!permission.granted) {
		return "blocked";
	}
	try {
		await register(PUSH_SETUP, userId);
	} catch (error) {
		// The server may have the phone already: take it back as far as we can.
		await turnOffPhoneAlerts().catch(() => undefined);
		throw error;
	}
	return "on";
}

/** Takes this phone off the server; the local note goes once that worked. */
export async function turnOffPhoneAlerts(): Promise<void> {
	const device = await readDevice();
	if (!device) {
		return;
	}
	await unregisterPhone(device.token);
	await SecureStore.deleteItemAsync(PUSH_DEVICE_KEY);
}

/**
 * On every start with a signed-in member: tells the server the phone is still
 * there. A phone that belonged to another member, or whose permission was
 * taken away in the phone's settings, is taken off instead. Never asks.
 */
export async function refreshPhoneAlerts(userId: string): Promise<void> {
	const device = await readDevice();
	if (!(PUSH_SETUP && device)) {
		return;
	}
	const permission = await PUSH_SETUP.notifications.getPermissionsAsync();
	if (device.userId !== userId || !permission.granted) {
		await turnOffPhoneAlerts();
		return;
	}
	await register(PUSH_SETUP, userId);
}

/**
 * Before signing out, while the session still works. When the server cannot
 * be reached the phone itself stops taking notices, and the note stays so the
 * next sign-in takes it off the server. Never throws.
 */
export async function leavePhoneAlerts(): Promise<void> {
	if (!PUSH_SETUP) {
		return;
	}
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			turnOffPhoneAlerts(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() => reject(new Error("timeout")),
					SIGN_OUT_WAIT_MS,
				);
			}),
		]);
	} catch {
		await PUSH_SETUP.notifications
			.unregisterForNotificationsAsync()
			.catch(() => undefined);
	} finally {
		clearTimeout(timer);
	}
}
