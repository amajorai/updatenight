import type { TwoStepMethod } from "@updatenight/config/two-step";

// The parts of the two-step pages that need no page: which way to confirm is
// offered first, and what an authenticator app needs to add the account.

const EVERY_METHOD: readonly TwoStepMethod[] = ["passkey", "app", "recovery"];

/**
 * The ways to confirm, the first one shown at once. A refusal that names none
 * offers them all; a passkey is left out in a browser without passkeys.
 */
export function offeredMethods(
	methods: readonly TwoStepMethod[] | undefined,
	passkeysWork: boolean
): TwoStepMethod[] {
	const named = methods?.length ? methods : EVERY_METHOD;
	return named.filter((method) => method !== "passkey" || passkeysWork);
}

const GROUPS_OF_FOUR = /.{1,4}/g;

/** The key in an otpauth:// address, in groups of four to type by hand. */
export function setupKey(totpURI: string): string {
	const secret = new URL(totpURI).searchParams.get("secret") ?? "";
	return secret.match(GROUPS_OF_FOUR)?.join(" ") ?? "";
}

/** The dark squares of a QR code as one SVG path, one unit each. */
export function qrPath(rows: readonly (readonly boolean[])[]): string {
	return rows
		.flatMap((row, y) =>
			row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))
		)
		.join("");
}

/** The recovery codes as the text file people keep. */
export function recoveryCodesText(codes: readonly string[]): string {
	return [
		"Update Night recovery codes",
		"Each code works once, when you do not have your phone or passkey.",
		"",
		...codes,
		"",
	].join("\n");
}
