import "server-only";
import { TIME_ZONE_COOKIE } from "@updatenight/ui/lib/time-zone";
import { cookies } from "next/headers";

/**
 * The time zone setting of this browser as its cookie holds it, or "" on a
 * first visit. The page renders its times with it, so they are right at once.
 */
export async function savedTimeZoneSetting(): Promise<string> {
	const jar = await cookies();
	return jar.get(TIME_ZONE_COOKIE)?.value ?? "";
}
