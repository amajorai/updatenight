import { createMiddleware } from "@tanstack/react-start";

const state = globalThis.__UPDATENIGHT_E2E_STATE__;

function sessionFromRequest(request) {
	const token = request.headers
		.get("cookie")
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith("un_e2e_session="))
		?.slice("un_e2e_session=".length);

	const userId = token === "admin"
		? "e2e-admin"
		: token === "member"
			? "e2e-user"
			: token === "new-user"
				? "e2e-new-user"
				: null;
	if (userId) {
		const user = state.users.find((candidate) => candidate.id === userId);
		if (!user) return null;
		return {
			user: {
				id: user.id,
				name: user.name,
				username: user.username,
				email: user.email,
				role: user.role,
				image: user.image,
			},
		};
	}

	return state.session;
}

export const authMiddleware = createMiddleware().server(
	async ({ next, request }) =>
		next({
			context: {
				session: sessionFromRequest(request),
				headers: request.headers,
			},
		}),
);

// Same rule as the real middleware: only a session with the admin role passes.
export const adminMiddleware = createMiddleware()
	.middleware([authMiddleware])
	.server(async ({ next, context }) => {
		if (!context.session || context.session.user?.role !== "admin") {
			throw new Error("Forbidden");
		}
		return next();
	});
