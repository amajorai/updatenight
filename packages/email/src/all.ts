import type { RenderedEmail } from "./render.ts";
import { renderDealInviteHtml } from "./templates/deal-invite.tsx";
import { renderDigest } from "./templates/digest.tsx";
import {
	SAMPLE_CONFIRM,
	SAMPLE_DAILY,
	SAMPLE_DEAL_INVITE,
	SAMPLE_FOLLOW,
	SAMPLE_JOB_MATCH,
	SAMPLE_REPLY,
	SAMPLE_TEAM_NOTICE,
	SAMPLE_WEEKLY,
	SAMPLES,
} from "./templates/fixtures.ts";
import { renderFollow } from "./templates/follow.tsx";
import { renderFoundingThankYou } from "./templates/founding-thank-you.tsx";
import { renderJobMatch } from "./templates/job-match.tsx";
import { renderMagicLink } from "./templates/magic-link.tsx";
import {
	renderDailyDigest,
	renderWeeklyDigest,
} from "./templates/newsletter/render.tsx";
import { renderNewsletterConfirmHtml } from "./templates/newsletter-confirm.tsx";
import { renderOrganizationInvitation } from "./templates/organization-invitation.tsx";
import { renderPasswordLink } from "./templates/password-link.tsx";
import { renderReply } from "./templates/reply.tsx";
import { renderTeamNotice } from "./templates/team-notice.tsx";
import { renderVerifyAccount } from "./templates/verify-account.tsx";
import { renderWelcome } from "./templates/welcome.tsx";

/** Every mail this package sends itself, rendered with its sample input. */
export const SAMPLE_EMAILS: Record<string, () => Promise<RenderedEmail>> = {
	welcome: () => renderWelcome(SAMPLES.welcome),
	"magic-link": () => renderMagicLink(SAMPLES.magicLink),
	"verify-account": () => renderVerifyAccount(SAMPLES.verifyAccount),
	"password-link": () => renderPasswordLink(SAMPLES.passwordLink),
	"founding-thank-you": () => renderFoundingThankYou(SAMPLES.foundingThankYou),
	digest: () => renderDigest(SAMPLES.digest),
	"organization-invitation": () =>
		renderOrganizationInvitation(SAMPLES.organizationInvitation),
	follow: () => renderFollow(SAMPLE_FOLLOW),
	reply: () => renderReply(SAMPLE_REPLY),
	"job-match": () => renderJobMatch(SAMPLE_JOB_MATCH),
	"team-notice": () => renderTeamNotice(SAMPLE_TEAM_NOTICE),
};

/**
 * The mails whose words, plain text and headers live in the scraper package
 * (the newsletter and the deal invites): here only their HTML, with sample
 * input.
 */
export const SAMPLE_HTML: Record<string, () => Promise<string>> = {
	"newsletter-weekly": () => renderWeeklyDigest(SAMPLE_WEEKLY),
	"newsletter-daily": () => renderDailyDigest(SAMPLE_DAILY),
	"newsletter-confirm": () => renderNewsletterConfirmHtml(SAMPLE_CONFIRM),
	"deal-invite": () => renderDealInviteHtml(SAMPLE_DEAL_INVITE),
};
