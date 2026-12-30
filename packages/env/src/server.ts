import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import { DEFAULT_SITE_URL } from "./site";

export const env = createEnv({
	skipValidation: !!process.env.SKIP_ENV_VALIDATION,
	server: {
		// Core — required for the app to start
		DATABASE_URL: z.string().min(1),
		BETTER_AUTH_SECRET: z.string().min(32),
		BETTER_AUTH_URL: z.string().url(),
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		CORS_ORIGIN: z.string().url().default("http://localhost:3000"),
		// Until when the old web address https://app.updatenight.com stays a
		// trusted origin of the auth server after the move to updatenight.com:
		// an ISO 8601 date and time with a zone, at most 8 days ahead when the
		// server starts. Optional. Kept a plain string so a bad value turns
		// the old address off with a warning instead of stopping the server
		// (packages/config/src/security.ts, readLegacyWebOriginUntil).
		LEGACY_WEB_ORIGIN_UNTIL: z.string().optional(),
		// The domain the session cookie is scoped to, so the web app can read
		// the session on its own host: a bare domain that both BETTER_AUTH_URL
		// and CORS_ORIGIN are under, or "off" for a host-only cookie. Optional;
		// production derives the domain the two hosts share (packages/auth/src/
		// cookie-domain.ts). Set "off" when the two hosts only share a public
		// hosting domain such as vercel.app, which browsers refuse as a cookie
		// domain.
		AUTH_COOKIE_DOMAIN: z.string().optional(),
		// Shared with the web server, which signs the address of the visitor it
		// calls the API for (packages/config/src/visitor-address.ts). Optional:
		// limits per visitor work as before until both servers have the same
		// value.
		VISITOR_ADDRESS_SECRET: z.string().min(32).optional(),

		// OAuth providers — optional; each provider requires both values
		GITHUB_CLIENT_ID: z.string().min(1).optional(),
		GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
		GOOGLE_CLIENT_ID: z.string().min(1).optional(),
		GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
		// Cloudflare Turnstile secret key. Optional: while it is unset the
		// captcha check is off and sign-in works as before. When set, email
		// sign-up, email sign-in, the password link and the verification mail
		// need a Turnstile token (packages/auth/src/captcha.ts).
		TURNSTILE_SECRET_KEY: z.string().min(1).optional(),

		// Public address of the web app, for the links the server builds
		// (sitemaps, feeds, emails, deal invites). Read through serverSiteUrl
		// in ./site.ts; listed here so a wrong value stops the server at start.
		SITE_URL: z.string().url().default(DEFAULT_SITE_URL),

		// GitHub stars scraping — optional, only needed for admin import feature
		GITHUB_USERNAME: z.string().optional(),
		// A fine-grained token with read access to public repositories only.
		// Every GitHub read of the scraper and of extract uses it, and their
		// answers reach the model, so it must never be able to read a private
		// repository. Optional: without it GitHub allows 60 requests an hour.
		GITHUB_PUBLIC_TOKEN: z.string().min(1).optional(),
		// Imports tools that public posts and projects link to and the directory
		// does not have (packages/scraper/src/references/config.ts). It spends
		// AI and writes entries, so it is off unless exactly "true".
		REFERENCE_IMPORT_ENABLED: z.enum(["true", "false"]).optional(),
		// Most links one run takes, 1 to 200; unset means 20.
		REFERENCE_IMPORT_LIMIT: z.string().optional(),
		// Hours between two runs, 1 to 168; unset means 4.
		REFERENCE_IMPORT_INTERVAL_HOURS: z.string().optional(),
		// "true" lets members add their closed issues and merged pull requests
		// of public repositories to their todo list. Needs GITHUB_PUBLIC_TOKEN
		// and GitHub sign-in; off, the option does not show.
		TODO_GITHUB_ENABLED: z.enum(["true", "false"]).optional(),
		// "true" reads new security advisories from GitHub and CISA every few
		// hours for the security incidents page.
		SECURITY_FEED_ENABLED: z.enum(["true", "false"]).optional(),

		// Billing (Polar) — optional, billing flows disabled when absent
		POLAR_ACCESS_TOKEN: z.string().min(1).optional(),
		POLAR_SANDBOX: z.enum(["true", "false"]).optional(),
		// Only needed with a personal access token; organization tokens carry it.
		POLAR_ORGANIZATION_ID: z.string().min(1).optional(),
		POLAR_SUCCESS_URL: z.string().url().optional(),
		POLAR_PRODUCT_PROJECT_PACK: z.string().min(1).optional(),
		// Optional one-time fee for a fast-track review of a submitted tool.
		// Without it (or without POLAR_ACCESS_TOKEN) the fast-track route is
		// not served: it answers 404 like any unknown route.
		POLAR_PRODUCT_FAST_TRACK: z.string().min(1).optional(),
		// Optional one-time price of a chosen launch day. Without it (or
		// without POLAR_ACCESS_TOKEN) no page offers a paid launch day and
		// POST /api/launches/checkout answers 404.
		POLAR_LAUNCH_DATE_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_WEBHOOK_SECRET: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_STARTER: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_NEWSLETTER: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_PLATINUM: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_SPOTLIGHT: z.string().min(1).optional(),

		// Email, sent through useSend (never Resend). Optional: without the key
		// a mail is skipped and logged, so sign-up and webhooks still work.
		USESEND_API_KEY: z.string().min(1).optional(),
		USESEND_URL: z.string().url().optional(),
		EMAIL_FROM: z.string().min(1).optional(),
		EMAIL_REPLY_TO: z.string().min(1).optional(),

		// AI — optional, falls back to Claude Code OAuth if configured
		GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
		ANTHROPIC_API_KEY: z.string().min(1).optional(),
		EMBEDDING_MODEL: z.string().default("gemini-embedding-2"),
		// Embeddings and AI chat through the OpenCode Go plan. When the key is set
		// it is used for both instead of the Google key.
		OPENCODE_API_KEY: z.string().min(1).optional(),
		OPENCODE_BASE_URL: z.string().url().optional(),
		// "true" lets a model read new public posts through OpenCode and hide
		// spam and abuse until an admin looks. Off without OPENCODE_API_KEY.
		POST_CHECK_ENABLED: z.enum(["true", "false"]).optional(),
		// The OpenCode model of that check; unset means the default model.
		POST_CHECK_MODEL: z.string().min(1).optional(),
		// The OpenCode model of AI chat; unset means the plan's default model.
		CHAT_MODEL: z.string().min(1).optional(),

		// Vector search (Postgres + pgvector) — optional, semantic search disabled when absent
		POSTGRES_URL: z.string().min(1).optional(),

		// Integrations — all optional
		AUTO_SCRAPE_CHANNELS: z.string().optional(),
		DISCORD_BOT_TOKEN: z.string().optional(),
		DISCORD_CHANNELS: z.string().optional(),
		TG_RELAY_URL: z.string().url().optional(),
		TG_RELAY_TOKEN: z.string().optional(),

		// Storage (Cloudflare R2) — optional, image uploads skipped when absent
		R2_ACCOUNT_ID: z.string().optional(),
		R2_ACCESS_KEY_ID: z.string().optional(),
		R2_SECRET_ACCESS_KEY: z.string().optional(),
		R2_BUCKET: z.string().optional(),
		R2_PUBLIC_URL: z.string().url().optional(),
		// Photos on community posts. Off unless exactly "true": then members
		// can upload and post them (needs R2_PUBLIC_URL and the values above).
		// Photos that are already on posts show either way. The web build has
		// its own switch, NEXT_PUBLIC_POST_PHOTOS=1; turn this one on first.
		POST_PHOTOS_ENABLED: z.enum(["true", "false"]).optional(),

		// Admin mail addresses (Cloudflare Email Routing), optional. Until all
		// three Cloudflare values are set, the admin Mail addresses page and its
		// link are hidden and /api/admin/mail answers 503. The token needs
		// Zone > Email Routing Rules > Edit on the zone and Account > Email
		// Routing Addresses > Edit on the account, nothing more.
		CLOUDFLARE_EMAIL_ROUTING_TOKEN: z.string().min(1).optional(),
		// The updatenight.com zone and the account that owns it.
		CLOUDFLARE_ZONE_ID: z.string().min(1).optional(),
		CLOUDFLARE_ACCOUNT_ID: z.string().min(1).optional(),
		// Comma-separated emails of the admins who manage every admin's mail
		// address. Other admins manage only their own.
		MAIL_OWNER_EMAILS: z.string().optional(),
		// Admin Socials page (#139): posts through Treg (https://treg.to). The
		// API side is off, /api/admin/socials answering 404, until
		// TREG_TOKEN_ENCRYPTION_KEY holds at least 32 characters; it seals the
		// Treg sign-in stored in the database. The web page also needs
		// TREG_SOCIALS_ENABLED=true on the web server.
		TREG_TOKEN_ENCRYPTION_KEY: z.string().optional(),
		// Another Treg site (https only); unset means https://treg.to.
		TREG_BASE_URL: z.string().optional(),
		// A Treg key used when no admin has signed in on the page.
		TREG_TOKEN: z.string().optional(),
		// The Treg team of TREG_TOKEN when it is a personal key.
		TREG_ORG_SLUG: z.string().optional(),
		// Linked accounts (#136): members link Bluesky and Mastodon and their
		// posts go there too. Off, /api/social-links answering 404, unless the
		// switch is "true" and the key, which seals the saved sign-ins, holds
		// at least 32 characters.
		SOCIAL_LINKS_ENABLED: z.enum(["true", "false"]).optional(),
		SOCIAL_LINKS_ENCRYPTION_KEY: z.string().optional(),
		// Outreach (row OR): all optional. Without both useSend values
		// nothing is sent; everything else (finder, import, queue, inbox,
		// webhooks) still runs. Read by packages/scraper/src/outreach/config.ts.
		OUTREACH_USESEND_URL: z.string().url().optional(),
		OUTREACH_USESEND_API_KEY: z.string().min(1).optional(),
		OUTREACH_USESEND_WEBHOOK_SECRET: z.string().min(1).optional(),
		// Signs the replies the Cloudflare Email Worker posts to
		// /api/outreach/webhooks/mail; without it that address answers 503.
		OUTREACH_INBOUND_SECRET: z.string().min(32).optional(),
		// Sender, for example "Jia Wei, Update Night" <jiawei@hello.updatenight.com>.
		OUTREACH_FROM: z.string().min(3).optional(),
		OUTREACH_PUBLIC_SITE_URL: z.string().url().optional(),
		// Comma-separated SNS topic ARNs whose SES notifications are accepted.
		OUTREACH_SNS_TOPIC_ARNS: z.string().optional(),
		// The S3 bucket SES receiving writes raw replies to, and its region.
		OUTREACH_INBOX_S3_BUCKET: z.string().min(3).optional(),
		OUTREACH_INBOX_S3_REGION: z.string().min(1).optional(),
		OUTREACH_INBOX_S3_ACCESS_KEY_ID: z.string().min(1).optional(),
		OUTREACH_INBOX_S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
		// "true" runs the send tick and the daily finder inside the server.
		OUTREACH_SCHEDULER_ENABLED: z.enum(["true", "false"]).optional(),
		// "true" only after Jia Wei approves the first send (through CEO).
		// Until then the outreach kill switch stays on and nothing is sent.
		OUTREACH_SENDING_APPROVED: z.enum(["true", "false"]).optional(),

		// Direct messages (packages/config/src/direct-messages.ts). Off unless
		// exactly "true"; while off, /api/messages answers 404 and no page shows.
		DIRECT_MESSAGES_ENABLED: z.enum(["true", "false"]).optional(),

		// The daily score of our own domain from Open Page Rank; off without the
		// key. "true" also emails the team inbox about a new all-time high.
		OPEN_PAGE_RANK_API_KEY: z.string().min(1).optional(),
		DOMAIN_RATING_EMAIL_ENABLED: z.enum(["true", "false"]).optional(),

		// Alerts (packages/api/src/lib/alerts/config.ts), all optional. Each
		// channel is off unless its switch is exactly "true" and its keys are
		// set; while every channel is off (the alert mails too), /api/alerts
		// answers 404 and the settings section is hidden.
		EMAIL_ALERTS_ENABLED: z.enum(["true", "false"]).optional(),
		JOB_ALERT_EMAILS_ENABLED: z.enum(["true", "false"]).optional(),
		TELEGRAM_ALERTS_ENABLED: z.enum(["true", "false"]).optional(),
		TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
		TELEGRAM_BOT_USERNAME: z.string().min(1).optional(),
		TELEGRAM_WEBHOOK_SECRET: z.string().min(16).optional(),
		// "1" lets the server point the bot's webhook at itself on start. Off
		// by default: the webhook may belong to the Telegram relay worker.
		TELEGRAM_SET_WEBHOOK: z.enum(["1", "0", "true", "false"]).optional(),
		WEB_PUSH_ENABLED: z.enum(["true", "false"]).optional(),
		VAPID_PUBLIC_KEY: z.string().min(1).optional(),
		VAPID_PRIVATE_KEY: z.string().min(1).optional(),
		VAPID_SUBJECT: z.string().min(1).optional(),

		// "true" lets members read a resume (PDF or text) into suggestions for
		// their profile. Off until Security has reviewed the file reading;
		// while off the route answers 404 and the web shows no file field.
		RESUME_IMPORT_ENABLED: z.enum(["true", "false"]).optional(),
		// Verified domains, both on unless "false", "0" or "off". The first is the
		// proof and badge of projects (routes/community-project-verified.ts), the
		// second reads every verified domain again from the API server.
		PROJECT_DOMAINS_ENABLED: z.string().optional(),
		DOMAIN_RECHECK_ENABLED: z.string().optional(),
		// Alerts in the phone app, through Expo's push service. Off by default.
		PHONE_PUSH_ENABLED: z.enum(["true", "false"]).optional(),
		EXPO_ACCESS_TOKEN: z.string().min(1).optional(),

		// The private Discord group of Pro members
		// (packages/api/src/lib/pro-discord/config.ts), all optional. Off unless
		// the switch is exactly "true" and all five settings are there; while it
		// is off, /api/pro-discord answers 404 and no page mentions the group.
		DISCORD_PRO_ENABLED: z.enum(["true", "false"]).optional(),
		DISCORD_PRO_BOT_TOKEN: z.string().min(1).optional(),
		DISCORD_PRO_CLIENT_ID: z.string().min(1).optional(),
		DISCORD_PRO_CLIENT_SECRET: z.string().min(32).optional(),
		DISCORD_PRO_GUILD_ID: z.string().min(1).optional(),
		DISCORD_PRO_ROLE_ID: z.string().min(1).optional(),

		// Event webhooks (packages/api/src/lib/event-webhooks/config.ts): off
		// unless the switch is exactly "true" and the key has 32+ characters.
		EVENT_WEBHOOKS_ENABLED: z.enum(["true", "false"]).optional(),
		EVENT_WEBHOOKS_SECRET_KEY: z.string().min(1).optional(),

		// Observability — optional
		POSTHOG_KEY: z.string().optional(),
		CRON_SECRET: z.string().min(1).optional(),
	},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
