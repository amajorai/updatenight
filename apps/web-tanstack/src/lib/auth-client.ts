import { polarClient } from "@polar-sh/better-auth";
import { env } from "@updatenight/env/web";
import { createAuthClient } from "better-auth/react";
import { adminClient, deviceAuthorizationClient, organizationClient, usernameClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
	baseURL: env.VITE_SERVER_URL,
	plugins: [polarClient(), usernameClient(), organizationClient(), adminClient(), deviceAuthorizationClient()],
});
