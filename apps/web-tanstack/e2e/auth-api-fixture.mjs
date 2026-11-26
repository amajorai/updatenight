const state = globalThis.__UPDATENIGHT_E2E_STATE__;

function userIdFromHeaders(headers) {
	const token = headers
		.get("cookie")
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith("un_e2e_session="))
		?.slice("un_e2e_session=".length);
	return token === "admin" ? "e2e-admin" : token === "new-user" ? "e2e-new-user" : "e2e-user";
}

function userById(id) {
	return state.users.find((user) => user.id === id) ?? null;
}

export const auth = {
	api: {
		listUsers: async ({ query }) => {
			state.userListQueries.push(structuredClone(query ?? {}));
			const search = query?.searchValue?.toLowerCase();
			const users = search
				? state.users.filter((user) => user.email.toLowerCase().includes(search))
				: state.users;
			return { users: structuredClone(users) };
		},
		setRole: async ({ body }) => {
			const user = userById(body.userId);
			if (user) user.role = body.role;
			return { user: user ? structuredClone(user) : null };
		},
		banUser: async ({ body }) => {
			const user = userById(body.userId);
			if (user) {
				user.banned = true;
				user.banReason = body.banReason ?? null;
				user.banExpires = body.banExpiresIn
					? new Date(Date.now() + body.banExpiresIn * 1000)
					: null;
			}
			return { user: user ? structuredClone(user) : null };
		},
		unbanUser: async ({ body }) => {
			const user = userById(body.userId);
			if (user) {
				user.banned = false;
				user.banReason = null;
				user.banExpires = null;
			}
			return { user: user ? structuredClone(user) : null };
		},
		revokeUserSessions: async ({ body }) => {
			state.sessions = state.sessions.filter((session) => session.userId !== body.userId);
			return { ok: true };
		},
		removeUser: async ({ body }) => {
			state.users = state.users.filter((user) => user.id !== body.userId);
			state.sessions = state.sessions.filter((session) => session.userId !== body.userId);
			return { ok: true };
		},
		createUser: async ({ body }) => {
			const id = `fixture-user-${state.users.length + 1}`;
			const user = {
				_id: id,
				id,
				name: body.name,
				email: body.email,
				username: body.email.split("@")[0],
				role: body.role,
				image: null,
				banned: false,
				createdAt: new Date(),
			};
			state.users.push(user);
			return { user: structuredClone(user) };
		},
		listUserSessions: async ({ body }) => ({
			sessions: structuredClone(
				state.sessions.filter((session) => session.userId === body.userId),
			),
		}),
		revokeUserSession: async ({ body }) => {
			state.sessions = state.sessions.filter((session) => session.token !== body.sessionToken);
			return { ok: true };
		},
		updateUser: async ({ body, headers }) => {
			const user = userById(userIdFromHeaders(headers));
			if (user) {
				user.name = body.name;
				user.username = body.username;
			}
			return { user: user ? structuredClone(user) : null };
		},
	},
};
