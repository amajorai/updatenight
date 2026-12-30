import { answered } from "@/src/lib/reach";

/** A publisher team the member is on. */
export interface ClaimTeam {
	id: string;
	name: string;
	slug: string;
}

/**
 * The teams of the signed-in member; null when they could not be read, which
 * is not the same as having none.
 */
export async function loadClaimTeams(
	list: () => Promise<{ data: unknown; error: unknown }>
): Promise<ClaimTeam[] | null> {
	const { data, error } = await answered(list());
	return error || !Array.isArray(data) ? null : (data as ClaimTeam[]);
}
