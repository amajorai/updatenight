import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * expo-notifications, when this build has it. The package is not in
 * package.json yet, so it is asked for inside a `try`: Metro then leaves a
 * missing package out instead of stopping the build, and the app shows no
 * alert settings. Only the parts the app uses are described here.
 */
interface Permission {
	canAskAgain: boolean;
	granted: boolean;
}

export interface NotificationResponse {
	notification: {
		date: number;
		request: {
			content: { data?: Record<string, unknown> | null };
			identifier: string;
		};
	};
}

export interface NotificationsModule {
	AndroidImportance: { DEFAULT: number };
	addNotificationResponseReceivedListener: (
		listener: (response: NotificationResponse) => void,
	) => { remove: () => void };
	clearLastNotificationResponse: () => void;
	getExpoPushTokenAsync: (options: {
		projectId: string;
	}) => Promise<{ data: string }>;
	getLastNotificationResponse: () => NotificationResponse | null;
	getPermissionsAsync: () => Promise<Permission>;
	requestPermissionsAsync: () => Promise<Permission>;
	setNotificationChannelAsync: (
		id: string,
		channel: { importance: number; name: string },
	) => Promise<unknown>;
	setNotificationHandler: (handler: {
		handleNotification: () => Promise<{
			shouldPlaySound: boolean;
			shouldSetBadge: boolean;
			shouldShowBanner: boolean;
			shouldShowList: boolean;
		}>;
	}) => void;
	unregisterForNotificationsAsync: () => Promise<void>;
}

export interface PushSetup {
	notifications: NotificationsModule;
	/** The Expo project the tokens belong to; `eas init` writes it in app.json. */
	projectId: string;
}

function loadNotifications(): NotificationsModule | null {
	try {
		return require("expo-notifications") as NotificationsModule;
	} catch {
		return null;
	}
}

function findSetup(): PushSetup | null {
	const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
	if (Platform.OS === "web" || typeof projectId !== "string" || !projectId) {
		return null;
	}
	const notifications = loadNotifications();
	return notifications ? { notifications, projectId } : null;
}

/** Null when this build cannot get alerts; then nothing about them shows. */
export const PUSH_SETUP = findSetup();
