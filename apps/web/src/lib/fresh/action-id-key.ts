import { createHash } from "node:crypto";

/**
 * The key next.config.ts gives Next for the ids of server actions: 32 bytes,
 * the same in every build. It protects nothing (see next.config.ts), so it is
 * made from a plain text instead of looking like a secret. Another text gives
 * every action a new id, which breaks the forms of every open tab once.
 */
export const SERVER_ACTION_ID_KEY = createHash("sha256")
	.update("updatenight server action ids v1")
	.digest("base64");
