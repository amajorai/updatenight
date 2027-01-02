import { auth } from "@updatenight/auth";
import { withVisitorAddress } from "@updatenight/auth/rate-limit";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sessionMiddleware } from "./middleware/auth.ts";
import { planCheckoutGuard } from "./middleware/plan-checkout.ts";
import { twoStepAuthGuard } from "./middleware/two-step-auth.ts";
import { accountInsights } from "./routes/account-insights.ts";
import { admin } from "./routes/admin.ts";
import { adminDomainRating } from "./routes/admin-domain-rating.ts";
import { adminMail } from "./routes/admin-mail.ts";
import { adminOutreach } from "./routes/admin-outreach.ts";
import { adminSocials } from "./routes/admin-socials.ts";
import { agent } from "./routes/agent.ts";
import { alertEmailLinks } from "./routes/alert-email.ts";
import { alerts, telegramWebhook } from "./routes/alerts.ts";
import { billing } from "./routes/billing.ts";
import { brands } from "./routes/brands.ts";
import { capabilities } from "./routes/capabilities.ts";
import { catalog } from "./routes/catalog.ts";
import { chat } from "./routes/chat.ts";
import { community } from "./routes/community.ts";
import { cron } from "./routes/cron.ts";
import { campaigns, deals } from "./routes/deals.ts";
import { dealsOwner } from "./routes/deals-owner.ts";
import { dealsPropose } from "./routes/deals-propose.ts";
import { entries } from "./routes/entries.ts";
import { eventWebhooks } from "./routes/event-webhooks.ts";
import { feedReading } from "./routes/feed-reading.ts";
import { follows } from "./routes/follows.ts";
import { forYouFeed, me } from "./routes/for-you.ts";
import { ingest } from "./routes/ingest.ts";
import { jobs } from "./routes/jobs.ts";
import { landings } from "./routes/landings.ts";
import { launches } from "./routes/launches.ts";
import { library } from "./routes/library.ts";
import { meLibrary } from "./routes/me-library.ts";
import { messages } from "./routes/messages.ts";
import { news } from "./routes/news.ts";
import { newsletter } from "./routes/newsletter.ts";
import { newsletterTracking } from "./routes/newsletter-tracking.ts";
import { orgDomains } from "./routes/org-domains.ts";
import { orgJobs } from "./routes/org-jobs.ts";
import { organizations } from "./routes/organizations.ts";
import { outreachOptOut } from "./routes/outreach-opt-out.ts";
import { outreachWebhooks } from "./routes/outreach-webhooks.ts";
import { phoneAlerts } from "./routes/phone-alerts.ts";
import { proDiscord } from "./routes/pro-discord.ts";
import { profile } from "./routes/profile.ts";
import { progressDrafts } from "./routes/progress-drafts.ts";
import { adminReferrals, referrals } from "./routes/referrals.ts";
import { reports } from "./routes/reports.ts";
import { search } from "./routes/search.ts";
import { securityAdvisories } from "./routes/security-advisories.ts";
import { seo } from "./routes/seo.ts";
import { share } from "./routes/share.ts";
import { signInProviders } from "./routes/sign-in-providers.ts";
import { socialLinks } from "./routes/social-links.ts";
import { sponsorshipSetup } from "./routes/sponsorship-setup.ts";
import { sponsorships } from "./routes/sponsorships.ts";
import { stacks } from "./routes/stacks.ts";
import { todos } from "./routes/todos.ts";
import { toolRequests } from "./routes/tool-requests.ts";
import { adminTwoStep, twoStep } from "./routes/two-step.ts";
import { usage } from "./routes/usage.ts";
import type { AppEnv } from "./types.ts";

const app = new Hono<AppEnv>();
app.use("*", bodyLimit({ maxSize: 8 * 1024 * 1024 }));

// Public and the same for everybody, so it sits in front of the session
// lookup.
app.route("/capabilities", capabilities);
app.route("/sign-in-providers", signInProviders);
// The newsletter pixel, tracked links, one-click unsubscribe and the
// provider webhook: no session is read, and every opened email loads one.
app.route("/newsletter", newsletterTracking);
// Telegram's alert bot webhook: checked by its secret header, not a session.
app.route("/alerts/telegram", telegramWebhook);
// The unsubscribe links of the alert mails: the signed token is the key.
app.route("/alerts/email", alertEmailLinks);
// The opt-out links of the outreach mails: the signed token is the key.
app.route("/outreach/opt-out", outreachOptOut);

app.use("*", async (c, next) => {
	if (c.req.path.startsWith("/auth/")) {
		await next();
		return;
	}
	await sessionMiddleware(c, next);
});

// The plugin checkout under /auth takes client-chosen products, discounts and
// metadata. Only a plan slug that is for sale gets through to it.
app.use("/auth/*", planCheckoutGuard());
// Admin routes of the auth server, and changes to the own sign-in, ask for a
// second step (middleware/two-step-auth.ts).
app.use("/auth/*", twoStepAuthGuard());
app.on(["POST", "GET"], "/auth/*", (c) =>
	auth.handler(withVisitorAddress(c.req.raw))
);

app.get("/health", (c) => c.json({ ok: true }));

app.route("/brands", brands);
app.route("/catalog", catalog);
app.route("/entries", entries);
app.route("/news", news);
app.route("/newsletter", newsletter);
app.route("/landings", landings);
app.route("/launches", launches);
app.route("/campaigns", campaigns);
app.route("/deals", deals);
// The merchant form, unsubscribe and the email provider webhook. Its paths
// are words, so they never meet the id paths of the public deals routes.
app.route("/deals", dealsOwner);
// Deals a signed-in member proposes, and where its proposals stand.
app.route("/deals", dealsPropose);
app.route("/library", library);
app.route("/jobs", jobs);
// Domains a team proves (DNS, meta tag or file) for its Verified badge.
app.route("/organizations", orgDomains);
app.route("/organizations", orgJobs);
app.route("/organizations", organizations);
// Signed delivery feedback and replies for outreach (useSend, SES via SNS,
// and the Cloudflare Email Worker).
app.route("/outreach/webhooks", outreachWebhooks);
app.route("/profile", profile);
app.route("/search", search);
// The security advisories that the security feed stored.
app.route("/security-advisories", securityAdvisories);
app.route("/chat", chat);
app.route("/agent", agent);
app.route("/community", community);
// Where the reader stopped in the feed.
app.route("/feed/reading", feedReading);
// For you and the signals it learns from.
app.route("/feed", forYouFeed);
app.route("/me", me);
app.route("/me", meLibrary);
// Mounted in front of the admin routes; it carries the same admin guard.
app.route("/admin/referrals", adminReferrals);
// Mounted in front of the admin routes; it carries the admin guard itself,
// behind its own "not configured" answer.
app.route("/admin/mail", adminMail);
app.route("/admin/domain-rating", adminDomainRating);
app.route("/admin/socials", adminSocials);
app.route("/admin/outreach", adminOutreach);
app.route("/admin/two-step", adminTwoStep);
app.route("/admin", admin);
// The second step of the signed-in account: where it stands, the answer to
// a confirm dialog, and new recovery codes.
app.route("/two-step", twoStep);
app.route("/billing", billing);
app.route("/ingest", ingest);
app.route("/cron", cron);
app.route("/sponsorships", sponsorships);
app.route("/sponsorships", sponsorshipSetup);
app.route("/stacks", stacks);
// Public todo lists of members, with their optional GitHub import.
app.route("/todos", todos);
app.route("/tool-requests", toolRequests);
app.route("/referrals", referrals);
app.route("/reports", reports);
// Token usage from `un usage --sync`, the profile card and the leaderboard.
app.route("/usage", usage);
// Progress posts from `un progress`: saved drafts, posted only on approve.
app.route("/progress-drafts", progressDrafts);
// The phone app's alerts; a 404 while PHONE_PUSH_ENABLED is off.
app.route("/alerts/phone", phoneAlerts);
// Telegram and browser alerts; every route is a 404 while its switch is off.
app.route("/alerts", alerts);
// Direct messages; every route is a 404 while the switch is off.
app.route("/messages", messages);
// Linked Bluesky and Mastodon accounts; a 404 while the switch is off.
app.route("/social-links", socialLinks);
// Signed posts to a member's own address; a 404 while the switch is off.
app.route("/event-webhooks", eventWebhooks);
// The private Discord group of Pro; every route is a 404 while it is off.
app.route("/pro-discord", proDiscord);
app.route("/", share);
// Follows of people and publishers, and their owners' stats.
app.route("/", follows);
// The Insights page: a member's own numbers, and the visits it counts.
app.route("/", accountInsights);
app.route("/", seo);

export { startAlertsInServer } from "./lib/alerts/server.ts";
export { startAutoScrapeInServer } from "./lib/auto-scrape.ts";
export { startDomainRatingInServer } from "./lib/domain-rating/scheduler.ts";
export { startDomainRecheckInServer } from "./lib/domain-recheck.ts";
export { startEventWebhooksInServer } from "./lib/event-webhooks/scheduler.ts";
export { startPhotoChecksInServer } from "./lib/hidden-photos-server.ts";
export { startIndexNowInServer } from "./lib/indexnow-scheduler.ts";
export { startInsightRollupInServer } from "./lib/insight-scheduler.ts";
export { startNewsletterInServer } from "./lib/newsletter-scheduler.ts";
export { startOutreachInServer } from "./lib/outreach/scheduler.ts";
export { startPostCheckInServer } from "./lib/post-check/scheduler.ts";
export { startProDiscordInServer } from "./lib/pro-discord/server.ts";
export { startReferenceImportInServer } from "./lib/reference-import.ts";
export { startSecurityFeedInServer } from "./lib/security-feed/scheduler.ts";
export { startCrossPostsInServer } from "./lib/social-links/server.ts";
export { startTodoGithubInServer } from "./lib/todo-github-scheduler.ts";
export { app };
export type AppType = typeof app;
