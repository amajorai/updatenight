import "server-only";
import { headers } from "next/headers";

type Session = {
	user: {
		id: string;
		email: string;
		name?: string;
		username?: string;
		image?: string | null;
		role?: string;
	};
} | null;

export async function getServerSession(): Promise<Session> {
	try {
		const headersList = await headers();
		const cookie = headersList.get("cookie") ?? "";
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/auth/get-session`,
			{
				headers: { cookie },
				cache: "no-store",
			}
		);
		if (!res.ok) {
			return null;
		}
		const data = (await res.json()) as { session?: Session; user?: unknown };
		if (!data || typeof data !== "object") {
			return null;
		}
		// Better Auth returns { session, user } at top level
		if ("user" in data && data.user) {
			return data as Session;
		}
		return null;
	} catch {
		return null;
	}
}
