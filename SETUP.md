# SETUP.md

This document covers every external service required to run the Update Night monorepo. All features are gated behind environment variables. None of the scrapers, AI features, auth, or billing will work without the credentials below.

---

## 1. MongoDB (DATABASE_URL)

Used for storing entries, users, and application data.

1. Go to [mongodb.com/cloud/atlas](https://mongodb.com/cloud/atlas) and create a free account.
2. Create a new project and deploy a free M0 cluster (any region).
3. Under **Database Access**, create a database user with a username and password.
4. Under **Network Access**, add `0.0.0.0/0` to allow connections from anywhere (or restrict to your IP/Fly.io egress IPs).
5. Click **Connect** on your cluster, choose **Drivers**, and copy the connection string.
6. Replace `<password>` with your database user's password and append the database name:

```
DATABASE_URL=mongodb+srv://user:pass@cluster.mongodb.net/updatenight
```

### Search needs nothing else

Search works with MongoDB alone, with no API key and no PostgreSQL. `POST /api/search` and `GET /api/news?q=` answer by keyword from two text indexes (entries: name, tags, categories, tagline, description; news: title, topics, summary). The server creates them on a new database at its first start. Keyword search is free, for visitors and accounts, and is limited only to 120 searches per minute per caller.

A database that already has a text index with other weights keeps it: MongoDB allows one text index per collection and the server never drops one. Search works on it with the old ranking. Bring it in line once after a deploy that changes the weights, at a quiet time (while an index is rebuilt, a few seconds, search answers from the name match alone):

```bash
# Dry run: prints what would change and changes nothing
DATABASE_URL=... bun packages/db/scripts/sync-text-indexes.ts
# Apply: drops and rebuilds an index only when its weights differ
DATABASE_URL=... bun packages/db/scripts/sync-text-indexes.ts --apply
```

---

## 2. PostgreSQL + pgvector (POSTGRES_URL)

Optional. Only semantic search uses it (vector similarity over entry embeddings), together with the key of section 8. Without it search answers by keyword from MongoDB. Self-hosted on Fly.io in the `sin` region.

### Create the machine

```bash
fly postgres create \
  --name updatenight-pg \
  --region sin \
  --vm-size shared-cpu-1x \
  --volume-size 10
```

The default Fly Postgres image does not include pgvector. Use a custom image instead, with an exact version, so a restart never brings another one:

```bash
fly postgres create \
  --name updatenight-pg \
  --region sin \
  --image-ref pgvector/pgvector:0.8.7-pg16
```

Or after creating the machine, SSH in and install the extension:

```bash
fly ssh console -a updatenight-pg
apt-get install -y postgresql-16-pgvector
```

Then connect to the database and enable the extension:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Connection string

Get the connection string from Fly:

```bash
fly postgres connect -a updatenight-pg
```

Or construct it manually:

```
POSTGRES_URL=postgresql://postgres:password@updatenight-pg.internal:5432/updatenight
```

For external access (local dev), use `fly proxy`:

```bash
fly proxy 5432 -a updatenight-pg
```

Then set:

```
POSTGRES_URL=postgresql://postgres:password@localhost:5432/updatenight
```

The `bootstrapPg()` function runs automatically on first start and creates the `entries` table with the vector column and HNSW index. No manual migration needed.

---

## 3. Better-Auth (BETTER_AUTH_SECRET, BETTER_AUTH_URL)

Used for session management and OAuth sign-in.

### Generate the secret

```bash
openssl rand -base64 32
```

Set the output as `BETTER_AUTH_SECRET`.

### Set the URL

`BETTER_AUTH_URL` must be the full base URL of the API server. In production this is your API domain. Locally it is `http://localhost:3000`.

```
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=your_32_char_secret
```

---

## 4. GitHub OAuth (GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET)

Used by Better-Auth for sign-in with GitHub.

1. Go to [github.com/settings/developers](https://github.com/settings/developers).
2. Click **New OAuth App**.
3. Set **Homepage URL** to your frontend domain (e.g. `http://localhost:3000`).
4. Set **Authorization callback URL** to:
   ```
   {BETTER_AUTH_URL}/api/auth/callback/github
   ```
5. Click **Register application**.
6. Copy the **Client ID** and generate a **Client Secret**.

Better Auth requests the `read:user` and `user:email` scopes so it can create an account even when a GitHub profile keeps its primary email private. Keep the client secret on the API server only.

```
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
```

---

## 5. Google OAuth (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)

Used by Better-Auth for sign-in with Google.

1. Go to [console.cloud.google.com](https://console.cloud.google.com).
2. Create a new project or select an existing one.
3. Navigate to **APIs and Services > Credentials**.
4. Click **Create Credentials > OAuth client ID**.
5. Choose **Web application**.
6. Under **Authorized redirect URIs**, add:
   ```
   {BETTER_AUTH_URL}/api/auth/callback/google
   ```
7. Copy the **Client ID** and **Client Secret**.

```
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
```

---

## 6. Polar (POLAR_ACCESS_TOKEN, POLAR_SUCCESS_URL, POLAR_WEBHOOK_SECRET)

Used for subscription billing and one-time purchases.

### Create products

1. Create an account at [polar.sh](https://polar.sh) and create an organization.
2. Create the following products with the listed prices:

| Product | Price | Environment variable |
|---|---|---|
| Pro, yearly | $99 per year | `POLAR_PRODUCT_PRO` |
| Pro, monthly | $9 per month | `POLAR_PRODUCT_PRO_MONTHLY` |
| Lifetime | $149 one-time | `POLAR_PRODUCT_LIFETIME` |
| Fast-track review (optional) | $19 one-time | `POLAR_PRODUCT_FAST_TRACK` |
| Featured listing (optional) | $99 one-time, runs 30 days | `POLAR_PRODUCT_SPONSOR_SPOTLIGHT` |
| Category sponsor (optional) | $199 per month | `POLAR_PRODUCT_SPONSOR_STARTER` |
| Homepage sponsor (optional) | $499 per month | `POLAR_PRODUCT_SPONSOR_PLATINUM` |

The buyer pays the price of the Polar product. The site shows the prices from `TIER_PRICES` and `SPONSORSHIP_TIERS` in `packages/config/src/constants.ts`, so keep the two equal. The code holds the amounts as plain numbers without a currency; the currency is the one of your Polar products.

Only Pro and Lifetime are sold as plans. The server sells at most 500 Lifetime plans, 5 category sponsor places per kind of entry and 1 homepage sponsor place. Studio, Team and the Project Pack are no longer sold and have no checkout. Set `POLAR_PRODUCT_STUDIO`, `POLAR_PRODUCT_STUDIO_MONTHLY` or `POLAR_PRODUCT_TEAM` only on an installation that still has such subscribers, so their renewals keep the plan.

The billing webhook takes the plan from the product ID that is set in these variables. The `tier` in a product's metadata (for example `{ "tier": "pro" }`) is read only for a product whose ID is not set here.

### Get the access token

Go to your Polar organization settings and create an access token with full permissions. The Black Friday and Cyber Monday codes (`BF30`, `CM30`) need the scopes `discounts:read` and `discounts:write`. Without them checkout still works, at list price.

### Set product IDs

Copy the product IDs from each product's settings page:

```
POLAR_PRODUCT_PRO=your_product_id
POLAR_PRODUCT_PRO_MONTHLY=your_product_id
POLAR_PRODUCT_LIFETIME=your_product_id
POLAR_PRODUCT_FAST_TRACK=your_product_id
POLAR_PRODUCT_SPONSOR_SPOTLIGHT=your_product_id
POLAR_PRODUCT_SPONSOR_STARTER=your_product_id
POLAR_PRODUCT_SPONSOR_PLATINUM=your_product_id
```

A checkout whose product ID is missing answers `503` and sells nothing. Fast-track review is an optional feature an operator turns on: while `POLAR_PRODUCT_FAST_TRACK` or `POLAR_ACCESS_TOKEN` is empty, the server does not serve `POST /api/tool-requests/:id/fast-track` (it answers `404` like any unknown route).

### Configure the webhook

1. Go to [polar.sh/settings/webhooks](https://polar.sh/settings/webhooks) (or your organization's webhook settings).
2. Add a new endpoint pointing to:
   ```
   {API_URL}/api/billing/webhook
   ```
3. Subscribe to `subscription.created`, `subscription.updated`, `subscription.canceled`, `subscription.revoked`, `order.paid` and `order.refunded`. Lifetime, the fast-track review and the featured listing are one-time products and start on `order.paid`. A full refund of Lifetime ends the plan on `order.refunded`.
4. Copy the webhook secret.

```
POLAR_ACCESS_TOKEN=your_polar_token
POLAR_SUCCESS_URL=http://localhost:3000/success
POLAR_WEBHOOK_SECRET=your_webhook_secret
```

### Close ended sponsorships

Sponsor placements end on their own date. Call `POST {API_URL}/api/cron/sponsorships-expire` once a day with the header `x-cron-secret` set to `CRON_SECRET`, so ended placements are closed and their entries are no longer marked.

### Deals calendar

The deals campaigns move on their own dates. Call `POST {API_URL}/api/cron/deals-calendar` once a day with the header `x-cron-secret` set to `CRON_SECRET`. Each run opens a campaign whose `inviteAt` has come, closes one whose `endsAt` has passed, and expires draft and published deals past their own end date or their campaign's end. It never moves a campaign backwards and sends no email (invites and reminders are the mail sender's job, behind its own flag). Add `?dryRun=1` to see what it would change without writing anything. The answer lists the campaigns it moved and the number of deals it expired, and the server log gets one line per change.

On the production host, a crontab line like this runs it at 00:05 Singapore time (16:05 UTC), with the secret read from a root-only file so it stays out of the crontab and the process list:

```
5 16 * * * curl -fsS -X POST -H @/etc/updatenight/cron-secret.header https://api.updatenight.com/api/cron/deals-calendar >> /var/log/updatenight-deals-calendar.log 2>&1
```

where `/etc/updatenight/cron-secret.header` holds the single line `x-cron-secret: <CRON_SECRET>` (mode 600). On the operator machine the same run is `bun run packages/db/src/deals-calendar-job.ts [--dry-run]` with `DATABASE_URL` set.

### Deals seasons

The next Black Friday and the next 12.12 are on the public calendar at `/deals` without any setup, because their dates follow a rule. A season takes deals only once it is a campaign. To create the missing campaigns, call `POST {API_URL}/api/cron/deals-seasons` with the header `x-cron-secret` set to `CRON_SECRET`. Call it with `?dryRun=1` first: that lists what it would insert and writes nothing. It only inserts a season whose slug is missing, never changes a campaign that is there, and needs one run a year, after 12.12. On the operator machine the same run is `bun run packages/db/src/deals-seed.ts [--dry-run]` with `DATABASE_URL` set.

Members can propose deals at `/deals/submit` from the campaign's `inviteAt` on, or earlier when an admin sets the campaign to Open. Every proposal is a draft with the source Member in `/admin/deals` until an admin publishes it. Other sales, such as 11.11, are created in the admin and then show on the calendar too.

### Watch GitHub repositories

Set `GITHUB_WATCH_ENABLED=true` to turn the GitHub watch on (it is off by default). Then call `POST {API_URL}/api/cron/github-watch?limit=50` every hour or so with the header `x-cron-secret` set to `CRON_SECRET`. Each call checks at most `limit` entries (200 at most) whose repository was last checked six hours ago or more, reads the head commit from the public git endpoint (no GitHub API quota), and discovers the components of a component library again when its repository has new commits. A call answers its counts within 8 seconds, or 202 when the run takes longer; the counts are then in the server log. It answers 409 while the run before is still going. On the operator machine the same run is `bun run bulk github-watch [--limit N]`. Settings, checks and the way back for production are in [docs/ops/github-watch-and-indexnow.md](docs/ops/github-watch-and-indexnow.md).

### Import tools from public posts

With `REFERENCE_IMPORT_ENABLED=true` (off by default) the server looks every `REFERENCE_IMPORT_INTERVAL_HOURS` hours (4) for links in public posts and showcase projects of the last 7 days that the directory does not have, and takes at most `REFERENCE_IMPORT_LIMIT` of them (20) through the same AI stages as every other import. A link is read only from a published post or project of a person with a public profile. Libraries, stacks and onboarding picks are never read.

The older links are a backfill that somebody starts by hand, with the header `x-cron-secret` set to `CRON_SECRET`:

1. `POST {API_URL}/api/cron/reference-import?backfill=1&dryRun=1` answers the counts. It writes nothing, opens no page and asks no AI, and works while the switch is off.
2. `POST {API_URL}/api/cron/reference-import?backfill=1&limit=50` starts one run of at most 50 links (200 at most) and answers its job id. Its counts are on that job under Admin, Scrape. Repeat until the dry run answers `newLinks: 0`.

---

## 7. Email through useSend (USESEND_API_KEY)

Account mail (welcome, sign-in link, verification, password link, founding thank-you, digest, organization invitation) goes through [useSend](https://usesend.com), self-hosted at `https://send.amajor.ai`. Without the key a mail is skipped and logged, so sign-up still works.

1. In useSend, verify your sending domain (e.g. `updatenight.com`) and create an API key.
2. Set the sender and the reply address. Replies go to `EMAIL_REPLY_TO`, and every mail invites them.

```
USESEND_API_KEY=us_your_key
USESEND_URL=https://send.amajor.ai
EMAIL_FROM="Update Night <no-reply@updatenight.com>"
EMAIL_REPLY_TO=hello@updatenight.com
```

The templates live in `packages/email/src/templates`, all on one layout (`packages/email/src/components/layout.tsx`), with every word in `packages/email/src/copy.ts`. `bun run --cwd packages/email preview [out-dir]` renders each one to HTML, plain text and screenshots at desktop and phone width, light and dark.

---

## 8. Google Gemini (GOOGLE_GENERATIVE_AI_API_KEY)

Optional. One key pays for AI chat (`POST /ai`) and for the embeddings of semantic search (`gemini-embedding-2`, 768 dimensions, stored in the pgvector table).

Without the key AI chat is off: `POST /ai` and `POST /api/chat` answer `503` and nothing is counted. Search is not off. `POST /api/search` then answers by keyword from the MongoDB text index (see section 1), with `"mode": "keyword"` in the answer, and `GET /api/capabilities` reports `chat` and `semanticSearch` as `false`. Browsing works without the key too.

What the key adds to search: with the key, `POSTGRES_URL` and embedded entries in the pgvector table, `POST /api/search` answers by meaning (`"mode": "semantic"`), so a query also finds entries that say the same in other words. When one of the three is missing, or a call to the provider fails, the same request is answered by keyword.

AI chat is the one feature with a cost per use, so it is the metered one: a free account has 5 chats per week, Pro and Lifetime have 60 per 24 hours and 300 per week. Semantic search is open to visitors (60 per hour per network address) and to accounts (300 per 24 hours on the free plan, 2,000 on Pro and Lifetime). The numbers are in `packages/config/src/constants.ts`.

1. Go to [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey).
2. Create a new key.

```
GOOGLE_GENERATIVE_AI_API_KEY=your_key
EMBEDDING_MODEL=gemini-embedding-2
```

### Embeddings through OpenCode Go (OPENCODE_API_KEY)

Optional. With `OPENCODE_API_KEY` set, the embeddings of semantic search are made through the OpenCode Go plan (`https://opencode.ai/inference/go/openai/v1/embeddings`) and the Google key is not used for them. This key alone, with `POSTGRES_URL`, turns semantic search on. AI chat stays off until `GOOGLE_GENERATIVE_AI_API_KEY` is set.

The model stays `EMBEDDING_MODEL` (`gemini-embedding-2`), so vectors made with one key can be compared with vectors made with the other. OpenCode bills embeddings at list price inside the monthly allowance of the plan. When the allowance is used up the request fails and search answers by keyword until it resets.

```
OPENCODE_API_KEY=your_key
```

---

## 9. Claude subscription logins (entry extraction)

Entry extraction (`extractEntryFromUrl`) and the JSON chat endpoint `POST /api/chat` run through the Claude Agent SDK on a Claude subscription login of the machine that runs them. They never run on an API key, and a call that would be billed to an API key is refused.

The login is found in this order: the config folders in `CLAUDE_ACCOUNT_DIRS` or under `CLAUDE_ACCOUNTS_ROOT`, a subscription token in `CLAUDE_CODE_OAUTH_TOKEN`, then the default login of the machine. A server without a login answers `503` on `POST /api/chat`; the streaming chat `POST /ai` does not need one.

---

## 10. GitHub Token (GITHUB_PUBLIC_TOKEN)

Optional. Raises GitHub's limit from 60 to 5,000 requests an hour for every GitHub read: the stars import, the README of each shared GitHub link, component discovery and deal contacts. Their answers reach the model, so the token must never be able to read a private repository.

1. Go to [github.com/settings/personal-access-tokens](https://github.com/settings/personal-access-tokens).
2. Create a **fine-grained** token with **Repository access: Public repositories (read-only)** and no other permissions.
3. Never use a classic token or one with the `repo` scope: it can read private repositories.

```
GITHUB_PUBLIC_TOKEN=github_pat_your_public_only_token
```

`GITHUB_TOKEN` is no longer read. Private and internal repositories are dropped in code as well: a private star is never stored, and a shared link to a private repo is skipped without reading its README.

---

## 11. Discord Bot (DISCORD_BOT_TOKEN, DISCORD_CHANNELS)

Used to monitor Discord channels for new posts and scrape them as entries.

1. Go to [discord.com/developers/applications](https://discord.com/developers/applications).
2. Click **New Application** and give it a name.
3. Go to the **Bot** tab, click **Add Bot**, and copy the **Token**.
4. Under **Privileged Gateway Intents**, enable **MESSAGE CONTENT INTENT**.
5. Go to **OAuth2 > URL Generator**, select the `bot` scope, and grant these permissions:
   - Read Messages / View Channels
   - Read Message History
6. Use the generated URL to invite the bot to your server.
7. Get the channel IDs you want to monitor (right-click a channel in Discord with Developer Mode enabled).

```
DISCORD_BOT_TOKEN=your_discord_token
DISCORD_CHANNELS=123456789,987654321
```

`DISCORD_CHANNELS` is a comma-separated list of channel IDs.

---

## 12. Telegram Relay (TG_RELAY_URL, TG_RELAY_TOKEN)

Used to pull posts from Telegram channels. The relay is a Cloudflare Worker that listens for forwarded messages, stores them in D1, and exposes a `GET /posts` endpoint.

1. Deploy the Telegram relay Cloudflare Worker (separate repo).
2. Configure the relay with an auth token and set up the Telegram bot that forwards posts into the worker.
3. Set `TG_RELAY_URL` to the base URL of your deployed worker (e.g. `https://your-worker.workers.dev`).
4. Set `TG_RELAY_TOKEN` to the auth token configured in the worker.

```
TG_RELAY_URL=https://your-worker.workers.dev
TG_RELAY_TOKEN=your_relay_token
```

---

## 13. Cloudflare R2 (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET)

Used for storing tool screenshots and OG images. Optional for local development -- screenshots return empty arrays until this is configured.

1. Log into the [Cloudflare dashboard](https://dash.cloudflare.com).
2. Go to **R2 Object Storage** and create a bucket named `updatenight-assets` (or any name).
3. Go to **Manage R2 API Tokens** and create a token with **Object Read & Write** permissions scoped to your bucket.
4. Copy the **Access Key ID**, **Secret Access Key**, and your **Account ID** (shown on the R2 overview page).

```
R2_ACCOUNT_ID=your_account_id
R2_ACCESS_KEY_ID=your_key_id
R2_SECRET_ACCESS_KEY=your_secret
R2_BUCKET=updatenight-assets
```

---

## 14. PostHog (POSTHOG_KEY)

Used for product analytics. Optional -- analytics calls are silently no-op when this is not set.

1. Create an account at [posthog.com](https://posthog.com).
2. Create a project and copy the **Project API Key** from the project settings.

```
POSTHOG_KEY=phc_your_key
```

---

## Local development .env template

Create `apps/server/.env` and `apps/web/.env.local`, then fill in the values from the sections above. The GitHub OAuth credentials belong only in `apps/server/.env`.

```
# App
NODE_ENV=development
CORS_ORIGIN=http://localhost:3001
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=your_32_char_secret

# Databases (POSTGRES_URL is optional: only semantic search uses it)
DATABASE_URL=mongodb+srv://user:pass@cluster.mongodb.net/updatenight
POSTGRES_URL=postgresql://user:pass@localhost:5432/updatenight

# Auth providers
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret

# Payments
POLAR_ACCESS_TOKEN=your_polar_token
POLAR_SUCCESS_URL=http://localhost:3000/success
POLAR_WEBHOOK_SECRET=your_webhook_secret
POLAR_PRODUCT_PRO=your_product_id
POLAR_PRODUCT_PRO_MONTHLY=your_product_id
POLAR_PRODUCT_LIFETIME=your_product_id
# Optional products: fast-track review and sponsor placements
POLAR_PRODUCT_FAST_TRACK=your_product_id
POLAR_PRODUCT_SPONSOR_SPOTLIGHT=your_product_id
POLAR_PRODUCT_SPONSOR_STARTER=your_product_id
POLAR_PRODUCT_SPONSOR_PLATINUM=your_product_id

# Email (useSend)
USESEND_API_KEY=us_your_key
USESEND_URL=https://send.amajor.ai
EMAIL_FROM="Update Night <no-reply@updatenight.com>"
EMAIL_REPLY_TO=hello@updatenight.com

# AI (optional: without the key AI chat is off and search answers by keyword)
GOOGLE_GENERATIVE_AI_API_KEY=your_key
EMBEDDING_MODEL=gemini-embedding-2

# Scraper
GITHUB_PUBLIC_TOKEN=github_pat_your_public_only_token
DISCORD_BOT_TOKEN=your_discord_token
DISCORD_CHANNELS=123456789,987654321
TG_RELAY_URL=https://your-worker.workers.dev
TG_RELAY_TOKEN=your_relay_token

# Storage (optional)
R2_ACCOUNT_ID=your_account_id
R2_ACCESS_KEY_ID=your_key_id
R2_SECRET_ACCESS_KEY=your_secret
R2_BUCKET=updatenight-assets

# Analytics (optional)
POSTHOG_KEY=phc_your_key

# Internal
CRON_SECRET=your_cron_secret
```

```dotenv
# apps/web/.env.local
NEXT_PUBLIC_SERVER_URL=http://localhost:3000
```
