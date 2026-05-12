export function trackClient(
	event: string,
	props?: Record<string, unknown>
): void {
	if (typeof window === "undefined") {
		return;
	}
	const posthog = (
		window as {
			posthog?: { capture: (e: string, p?: Record<string, unknown>) => void };
		}
	).posthog;
	posthog?.capture(event, props);
}
