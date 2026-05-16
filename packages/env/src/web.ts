import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	clientPrefix: "VITE_",
	client: {
		VITE_SERVER_URL: z.url(),
		VITE_DOCS_URL: z.string().url().optional(),
	},
	// biome-ignore lint/suspicious/noExplicitAny: Vite import.meta.env requires any cast
	runtimeEnv: (import.meta as any).env,
	emptyStringAsUndefined: true,
});
