import { trustedMutation } from "@updatenight/config/security";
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
        if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !trustedMutation(request.headers, request.url, [process.env.CORS_ORIGIN ?? ""])) {
            throw new Error("Untrusted origin");
        }
        return next({ context: { session, headers: request.headers } });
	},
);

export const adminMiddleware = createMiddleware().middleware([authMiddleware]).server(async ({ next, context }) => {
    if (!context.session || (context.session.user as { role?: string }).role !== "admin") throw new Error("Forbidden");
    return next();
});
