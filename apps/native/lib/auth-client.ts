import { expoClient } from "@better-auth/expo/client";
import { env } from "@updatenight/env/native";
import { organizationClient, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { onSessionLost } from "./api";

const configuredScheme = Constants.expoConfig?.scheme;
const scheme = Array.isArray(configuredScheme)
	? (configuredScheme[0] ?? "updatenight")
	: (configuredScheme ?? "updatenight");
const plugins = [
	...(Platform.OS === "web"
		? []
		: [
				expoClient({
					scheme,
					storagePrefix: scheme,
					storage: SecureStore,
				}),
			]),
	organizationClient(),
	twoFactorClient(),
];

export const authClient = createAuthClient({
	baseURL: env.EXPO_PUBLIC_SERVER_URL,
	plugins,
});

// Pages that ask who is signed in then offer to sign in again.
onSessionLost(() => authClient.$store.notify("$sessionSignal"));
