import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	skipValidation: !!process.env.SKIP_ENV_VALIDATION,
	server: {
		DATABASE_URL: z.string().min(1),
		POSTGRES_URL: z.string().min(1),
		BETTER_AUTH_SECRET: z.string().min(32),
		BETTER_AUTH_URL: z.string().url(),
		POLAR_ACCESS_TOKEN: z.string().min(1),
		POLAR_SANDBOX: z.enum(["true", "false"]).optional(),
		POLAR_SUCCESS_URL: z.url(),
		POLAR_WEBHOOK_SECRET: z.string().min(1).optional(),
		CORS_ORIGIN: z.string().url(),
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		RESEND_KEY: z.string().min(1),
		GITHUB_TOKEN: z.string().min(1),
		DISCORD_BOT_TOKEN: z.string().optional(),
		DISCORD_CHANNELS: z.string().optional(),
		TG_RELAY_URL: z.string().url().optional(),
		TG_RELAY_TOKEN: z.string().optional(),
		R2_ACCOUNT_ID: z.string().optional(),
		R2_ACCESS_KEY_ID: z.string().optional(),
		R2_SECRET_ACCESS_KEY: z.string().optional(),
		R2_BUCKET: z.string().optional(),
		R2_PUBLIC_URL: z.string().url().optional(),
		GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1),
		ANTHROPIC_API_KEY: z.string().min(1).optional(),
		EMBEDDING_MODEL: z.string().default("text-embedding-004"),
		POSTHOG_KEY: z.string().optional(),
		POLAR_PRODUCT_SPONSOR_STARTER: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_NEWSLETTER: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_PLATINUM: z.string().min(1).optional(),
		POLAR_PRODUCT_SPONSOR_SPOTLIGHT: z.string().min(1).optional(),
		CRON_SECRET: z.string().min(1).optional(),
	},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
