import { renderSiteImage } from "./og-image";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// The default site card never changes, so cache it indefinitely.
export const revalidate = false;

export function GET() {
	return renderSiteImage({});
}
