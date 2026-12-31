import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";

/** Who left which team, as /organization/leave answers it. */
interface FormerMember {
	organizationId: string;
	role: string;
	userId: string;
}

/**
 * Runs a step after somebody left a team. better-auth has organizationHooks
 * for a member who is removed, and none for one who leaves.
 */
export function teamLeave(afterLeave: (left: FormerMember) => Promise<void>) {
	return {
		hooks: {
			after: [
				{
					handler: createAuthMiddleware(async (ctx) => {
						const left = ctx.context.returned as FormerMember | undefined;
						// A refusal, such as to the only owner, is an error here.
						if (left?.userId && !isAPIError(left)) {
							await afterLeave(left);
						}
					}),
					matcher: (ctx) => ctx.path === "/organization/leave",
				},
			],
		},
		id: "team-leave",
	} satisfies BetterAuthPlugin;
}
