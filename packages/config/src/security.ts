const EXTENSION_ORIGIN =
	/^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i;

export function configuredExtensionOrigins(
	value: string | undefined
): string[] {
	return (value ?? "")
		.split(",")
		.map((origin) => origin.trim())
		.filter((origin) => EXTENSION_ORIGIN.test(origin));
}

export function safeRedirect(value: string | undefined): string {
	if (
		!value?.startsWith("/") ||
		value.startsWith("//") ||
		Array.from(value).some((character) => {
			const code = character.charCodeAt(0);
			return code === 92 || code <= 31 || code === 127;
		})
	) {
		return "/dashboard";
	}
	return value;
}

export function trustedMutation(
	headers: Headers,
	requestUrl: string,
	allowedOrigins: string[]
): boolean {
	if (!headers.has("cookie")) {
		return true;
	}
	const origin = headers.get("origin");
	if (!origin || origin === "null") {
		return false;
	}
	try {
		return [new URL(requestUrl).origin, ...allowedOrigins].includes(
			new URL(origin).origin
		);
	} catch {
		return false;
	}
}
