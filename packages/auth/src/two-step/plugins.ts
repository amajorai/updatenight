import { passkey } from "@better-auth/passkey";
import { twoFactor } from "better-auth/plugins";

/**
 * The authenticator app and passkeys. `webOrigin` is where people sign in
 * (CORS_ORIGIN): a passkey works on that host only.
 */
export function twoStepPlugins(webOrigin: string) {
	const { hostname, origin } = new URL(webOrigin);
	return [
		// allowPasswordless: an account made with GitHub or Google has no
		// password to ask for.
		twoFactor({ allowPasswordless: true, issuer: "Update Night" }),
		passkey({
			// The passkey stands in for a password and a code, so the device
			// must check the person (fingerprint, face or PIN).
			authenticatorSelection: {
				residentKey: "preferred",
				userVerification: "required",
			},
			origin,
			rpID: hostname,
			rpName: "Update Night",
		}),
	] as const;
}
