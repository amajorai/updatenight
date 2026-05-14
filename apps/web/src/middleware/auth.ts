import { createMiddleware } from "@tanstack/react-start";

import { authClient } from "@/lib/auth-client";

export const authMiddleware = createMiddleware().server(
	async ({ next, request }) => {
		let session = null;
		try {
			const result = await authClient.getSession({
				fetchOptions: { headers: request.headers },
			});
			session = result?.data ?? null;
		} catch {
			// unauthenticated or auth server unavailable — treat as no session
		}
		return next({ context: { session, headers: request.headers } });
	},
);
