// The mocked second step of a sign-in: which codes are right.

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
