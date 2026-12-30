// The popup closes at a click beside it, and the browser then stops its
// requests. A request with `keepalive` goes on, so a save that started also
// arrives. The browser refuses one with a body over 64 KiB, so a larger body
// is sent the plain way.

const KEPT_BYTES_MAX = 60_000;

export function keepSending(body: BodyInit | null | undefined): { keepalive?: true } {
	if (typeof body === "string" && new TextEncoder().encode(body).length > KEPT_BYTES_MAX) return {};
	return { keepalive: true };
}
