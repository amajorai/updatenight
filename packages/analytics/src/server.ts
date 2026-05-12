import { env } from "@updatenight/env/server";
import { PostHog } from "posthog-node";

let client: PostHog | null = null;

function getClient(): PostHog | null {
	if (!env.POSTHOG_KEY) {
		return null;
	}
	if (!client) {
		client = new PostHog(env.POSTHOG_KEY, { host: "https://app.posthog.com" });
	}
	return client;
}

export function trackServer(
	event: string,
	props?: Record<string, unknown>,
	userId?: string
): void {
	const ph = getClient();
	if (!ph) {
		return;
	}
	ph.capture({
		distinctId: userId ?? "server",
		event,
		properties: props,
	});
}

export async function shutdownAnalytics(): Promise<void> {
	await client?.shutdown();
}
