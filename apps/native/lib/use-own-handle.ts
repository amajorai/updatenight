import { useQuery } from "@tanstack/react-query";

import { authClient } from "@/lib/auth-client";
import { getOwnProfile } from "@/lib/community-api";

const FIVE_MINUTES = 5 * 60 * 1000;

/** The handle of the person's own profile; null without one or signed out. */
export function useOwnHandle(): string | null {
	const { data: session } = authClient.useSession();
	const user = session?.user;
	const { data } = useQuery({
		enabled: Boolean(user),
		queryFn: getOwnProfile,
		// The profile tab shows the same answer.
		queryKey: ["own-profile", user?.id],
		staleTime: FIVE_MINUTES,
	});
	return data?.profile?.handle ?? null;
}
