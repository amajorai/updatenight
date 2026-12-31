// The admin area of the API. Every route below is for admins only; each topic
// has its own file.

import { Hono } from "hono";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import { keepMergedStory } from "../middleware/merged-story.ts";
import type { AppEnv } from "../types.ts";
import { adminAccountRemoval } from "./admin-account-removal.ts";
import { adminAutoScrape } from "./admin-auto-scrape.ts";
import { adminBrandClaims } from "./admin-brand-claims.ts";
import { adminBrands } from "./admin-brands.ts";
import { adminCandidates } from "./admin-candidates.ts";
import { adminDeals } from "./admin-deals.ts";
import { adminEntries } from "./admin-entries.ts";
import { adminEntryBulk } from "./admin-entry-bulk.ts";
import { adminEvents } from "./admin-events.ts";
import { adminNews } from "./admin-news.ts";
import { adminNewsletter } from "./admin-newsletter.ts";
import { adminPostCheck } from "./admin-post-check.ts";
import { adminPostHistory } from "./admin-post-history.ts";
import { adminReports } from "./admin-reports.ts";
import { adminScrape } from "./admin-scrape.ts";
import { adminSponsorships } from "./admin-sponsorships.ts";
import { adminStats } from "./admin-stats.ts";
import { adminUsers } from "./admin-users.ts";

const admin = new Hono<AppEnv>();

admin.use("*", requireRoleMiddleware("admin"));
admin.patch("/news/:id", keepMergedStory);

admin.route("/", adminEntries);
admin.route("/", adminEvents);
admin.route("/", adminCandidates);
admin.route("/", adminEntryBulk);
admin.route("/", adminUsers);
admin.route("/", adminBrandClaims);
admin.route("/", adminSponsorships);
admin.route("/", adminScrape);
// Deals campaigns and deals: /campaigns, /deals (behind the guard above).
admin.route("/", adminDeals);
admin.route("/", adminAccountRemoval);
admin.route("/", adminAutoScrape);
admin.route("/", adminNewsletter);
admin.route("/", adminBrands);
admin.route("/", adminNews);
admin.route("/", adminReports);
admin.route("/", adminPostCheck);
admin.route("/", adminPostHistory);
admin.route("/", adminStats);

export { admin };
