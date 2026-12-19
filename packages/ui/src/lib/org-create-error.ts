/** The error better-auth's organization.create hands back. */
export interface CreateOrganizationError {
	code?: string;
	message?: string;
	status?: number;
}

/**
 * What the Create publisher dialog says when the server refuses. The
 * better-auth codes become plain words; the publisher limit already comes
 * with its own plain message from the server (publisher-limit.ts).
 */
export function createPublisherErrorMessage(
	error: CreateOrganizationError,
	slug: string
): string {
	switch (error.code) {
		case "PUBLISHER_LIMIT_REACHED":
			return (
				error.message ??
				"You have reached the number of publishers your plan includes."
			);
		case "ORGANIZATION_ALREADY_EXISTS":
		case "ORGANIZATION_SLUG_ALREADY_TAKEN":
			return `The address ${slug} is already taken. Try a different name.`;
		case "YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS":
			return "You have reached the number of publishers your plan includes.";
		case "YOU_ARE_NOT_ALLOWED_TO_CREATE_A_NEW_ORGANIZATION":
			return "This account cannot create publishers.";
		default:
			break;
	}
	if (error.status === 401) {
		return "Your session has ended. Sign in again, then create the publisher.";
	}
	if (error.status === 429) {
		return "Too many tries. Wait a minute, then try again.";
	}
	return error.message || "Could not create the publisher. Try again.";
}
