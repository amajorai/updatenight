// From "/client": the package's main entry also brings its server half, the
// whole Polar SDK, into every page.
import { polarClient } from "@polar-sh/better-auth/client";
import {
	adminClient,
	deviceAuthorizationClient,
	organizationClient,
	usernameClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { apiBase } from "./api-base";

export const authClient = createAuthClient({
	// The web origin in the browser (next.config.ts forwards /api/auth to the
	// API server), so the session cookie lands where the web server reads it.
	baseURL: apiBase(),
	plugins: [
		polarClient(),
		usernameClient(),
		organizationClient(),
		adminClient(),
		deviceAuthorizationClient(),
	],
});
