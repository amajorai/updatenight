import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	clientPrefix: "EXPO_PUBLIC_",
	client: {
		EXPO_PUBLIC_SERVER_URL: z.url(),
	},
	// Expo writes a value into a release app only where it is read by its full
	// name. The whole process.env is empty there, and the app stops at start.
	runtimeEnv: {
		EXPO_PUBLIC_SERVER_URL: process.env.EXPO_PUBLIC_SERVER_URL,
	},
	emptyStringAsUndefined: true,
});
