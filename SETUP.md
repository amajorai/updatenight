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

---

## 2. PostgreSQL + pgvector (POSTGRES_URL)

Used for vector similarity search over entry embeddings. Self-hosted on Fly.io in the `sin` region.

### Create the machine

```bash
fly postgres create \
  --name updatenight-pg \
  --region sin \
  --vm-size shared-cpu-1x \
  --volume-size 10
```

The default Fly Postgres image does not include pgvector. Use a custom image instead:

```bash
fly postgres create \
  --name updatenight-pg \
  --region sin \
  --image-ref ghcr.io/pgvector/pgvector:pg16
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
2. Create the following products with the listed prices and metadata:

| Product | Price | Metadata |
|---|---|---|
| Pro | $99 SGD / year | `{ "tier": "pro" }` |
| Studio | $299 SGD / year | `{ "tier": "studio" }` |
| Team | $15 SGD / seat / month | `{ "tier": "team" }` |
| Lifetime | $149 SGD one-time | `{ "tier": "lifetime" }` |
| Project Pack | $19 SGD one-time | `{ "tier": "project_pack" }` |

Set the metadata on each product under the product settings. The billing webhook handler reads `tier` from product metadata to assign the correct access level.

### Get the access token

Go to your Polar organization settings and create an access token with full permissions.

### Set product IDs

Copy the product IDs from each product's settings page:

```
POLAR_PRODUCT_PRO=your_product_id
POLAR_PRODUCT_STUDIO=your_product_id
POLAR_PRODUCT_LIFETIME=your_product_id
```

### Configure the webhook

1. Go to [polar.sh/settings/webhooks](https://polar.sh/settings/webhooks) (or your organization's webhook settings).
2. Add a new endpoint pointing to:
   ```
   {API_URL}/api/billing/webhook
   ```
3. Subscribe to: `subscription.created`, `subscription.updated`, `subscription.canceled`.
4. Copy the webhook secret.

```
POLAR_ACCESS_TOKEN=your_polar_token
POLAR_SUCCESS_URL=http://localhost:3000/success
POLAR_WEBHOOK_SECRET=your_webhook_secret
```

---

## 7. Resend (RESEND_KEY)

Used for transactional email.

1. Create an account at [resend.com](https://resend.com).
2. Add your sending domain (e.g. `updatenight.com`) and verify it by adding the DNS records shown.
3. Go to **API Keys** and create a new key with full access.
4. The from address used in code is `Update Night <hello@updatenight.com>`. Make sure `hello@updatenight.com` is authorized on your verified domain.

```
RESEND_KEY=re_your_key
```

---

## 8. Anthropic (ANTHROPIC_KEY)

Used for entry extraction (`extractEntryFromUrl`) and the chat endpoint. The model is `claude-sonnet-4-5`.

1. Go to [console.anthropic.com](https://console.anthropic.com).
2. Navigate to **API Keys** and create a new key.

```
ANTHROPIC_KEY=sk-ant-your_key
```

---

## 9. OpenAI (OPENAI_KEY)

Used for generating embeddings with `text-embedding-3-small` (1536 dimensions). Embeddings are stored in the pgvector table and used for semantic search.

1. Go to [platform.openai.com](https://platform.openai.com).
2. Navigate to **API Keys** and create a new key.

```
OPENAI_KEY=sk-your_key
EMBEDDING_MODEL=text-embedding-3-small
```

---

## 10. GitHub Token (GITHUB_TOKEN)

Used by the GitHub stars scraper to read a user's starred repositories.

1. Go to [github.com/settings/tokens](https://github.com/settings/tokens).
2. Create a **Personal access token (classic)** or a fine-grained token.
3. Grant the `read:user` scope (classic) or read access to user data (fine-grained).

```
GITHUB_TOKEN=ghp_your_token
```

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

# Databases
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
POLAR_PRODUCT_STUDIO=your_product_id
POLAR_PRODUCT_LIFETIME=your_product_id

# Email
RESEND_KEY=re_your_key

# AI
ANTHROPIC_KEY=sk-ant-your_key
OPENAI_KEY=sk-your_key
EMBEDDING_MODEL=text-embedding-3-small

# Scraper
GITHUB_TOKEN=ghp_your_token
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
NEXT_PUBLIC_DOCS_URL=http://localhost:4000
```
