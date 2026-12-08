import { auth } from "@updatenight/auth";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sessionMiddleware } from "./middleware/auth.ts";
import { planCheckoutGuard } from "./middleware/plan-checkout.ts";
import { admin } from "./routes/admin.ts";
import { billing } from "./routes/billing.ts";
import { brands } from "./routes/brands.ts";
import { capabilities } from "./routes/capabilities.ts";
import { catalog } from "./routes/catalog.ts";
import { chat } from "./routes/chat.ts";
import { community } from "./routes/community.ts";
import { cron } from "./routes/cron.ts";
import { campaigns, deals } from "./routes/deals.ts";
import { dealsOwner } from "./routes/deals-owner.ts";
import { entries } from "./routes/entries.ts";
import { ingest } from "./routes/ingest.ts";
import { landings } from "./routes/landings.ts";
import { library } from "./routes/library.ts";
import { news } from "./routes/news.ts";
import { newsletter } from "./routes/newsletter.ts";
import { newsletterTracking } from "./routes/newsletter-tracking.ts";
import { organizations } from "./routes/organizations.ts";
import { profile } from "./routes/profile.ts";
import { adminReferrals, referrals } from "./routes/referrals.ts";
import { search } from "./routes/search.ts";
import { seo } from "./routes/seo.ts";
import { share } from "./routes/share.ts";
import { sponsorships } from "./routes/sponsorships.ts";
import { toolRequests } from "./routes/tool-requests.ts";
import { waitlist } from "./routes/waitlist.ts";
import type { AppEnv } from "./types.ts";

const app = new Hono<AppEnv>();
app.use("*", bodyLimit({ maxSize: 8 * 1024 * 1024 }));

// Public and the same for everybody, so it sits in front of the session
// lookup.
app.route("/capabilities", capabilities);
// The newsletter pixel, tracked links, one-click unsubscribe and the
// provider webhook: no session is read, and every opened email loads one.
app.route("/newsletter", newsletterTracking);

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
app.on(["POST", "GET"], "/auth/*", (c) => auth.handler(c.req.raw));

app.get("/health", (c) => c.json({ ok: true }));

app.route("/brands", brands);
app.route("/catalog", catalog);
app.route("/entries", entries);
app.route("/news", news);
app.route("/newsletter", newsletter);
app.route("/landings", landings);
app.route("/campaigns", campaigns);
app.route("/deals", deals);
// The merchant form, unsubscribe and the email provider webhook. Its paths
// are words, so they never meet the id paths of the public deals routes.
app.route("/deals", dealsOwner);
app.route("/library", library);
app.route("/organizations", organizations);
app.route("/profile", profile);
app.route("/search", search);
app.route("/chat", chat);
app.route("/community", community);
// Mounted in front of the admin routes; it carries the same admin guard.
app.route("/admin/referrals", adminReferrals);
app.route("/admin", admin);
app.route("/billing", billing);
app.route("/ingest", ingest);
app.route("/cron", cron);
app.route("/sponsorships", sponsorships);
app.route("/tool-requests", toolRequests);
app.route("/referrals", referrals);
app.route("/waitlist", waitlist);
app.route("/", share);
app.route("/", seo);

export { startAutoScrapeInServer } from "./lib/auto-scrape.ts";
export { startNewsletterInServer } from "./lib/newsletter-scheduler.ts";
export { app };
export type AppType = typeof app;
