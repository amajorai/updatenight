import type { RenderedEmail } from "./render.ts";
import { renderDigest } from "./templates/digest.tsx";
import { SAMPLES } from "./templates/fixtures.ts";
import { renderFoundingThankYou } from "./templates/founding-thank-you.tsx";
import { renderMagicLink } from "./templates/magic-link.tsx";
import { renderOrganizationInvitation } from "./templates/organization-invitation.tsx";
import { renderPasswordLink } from "./templates/password-link.tsx";
import { renderVerifyAccount } from "./templates/verify-account.tsx";
import { renderWelcome } from "./templates/welcome.tsx";

/** Every mail Update Night sends, rendered with its sample input. */
export const SAMPLE_EMAILS: Record<string, () => Promise<RenderedEmail>> = {
	welcome: () => renderWelcome(SAMPLES.welcome),
	"magic-link": () => renderMagicLink(SAMPLES.magicLink),
	"verify-account": () => renderVerifyAccount(SAMPLES.verifyAccount),
	"password-link": () => renderPasswordLink(SAMPLES.passwordLink),
	"founding-thank-you": () => renderFoundingThankYou(SAMPLES.foundingThankYou),
	digest: () => renderDigest(SAMPLES.digest),
	"organization-invitation": () =>
		renderOrganizationInvitation(SAMPLES.organizationInvitation),
};
