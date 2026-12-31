// The mocked sign-in: who is signed in, and which codes of its second step are
// right.

export const APP_CODE = "246810";
export const RECOVERY_CODE = "aB3dE-fG7hI";

/** What the auth server says to a wrong code; null for a right one. */
export function secondStepRefusal(pathname, code) {
	if (pathname.endsWith("/verify-totp")) {
		return code === APP_CODE
			? null
			: { code: "INVALID_CODE", message: "Invalid code" };
	}
	return code === RECOVERY_CODE
		? null
		: { code: "INVALID_BACKUP_CODE", message: "Invalid backup code" };
}

/** What the auth server says about a signed-in person. */
export function makeSession(name = "Native Test Builder", email = "native@example.test") {
	return {
		session: {
			id: "session-native-e2e",
			token: "native-e2e-session-token",
			userId: "user-native-e2e",
			expiresAt: "2030-01-01T00:00:00.000Z",
			createdAt: "2029-01-01T00:00:00.000Z",
			updatedAt: "2029-01-01T00:00:00.000Z",
		},
		user: {
			id: "user-native-e2e",
			name,
			email,
			image: null,
			role: "user",
		},
	};
}
