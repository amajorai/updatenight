import { ApiError, isNotFoundError } from "@/src/lib/api-error";

const HTTP_TOO_MANY = 429;

/** What to tell a person whose report was not taken. */
export function reportFailure(error: unknown, noun: string): string {
	if (isNotFoundError(error)) {
		return `This ${noun} is no longer here.`;
	}
	return error instanceof ApiError && error.status === HTTP_TOO_MANY
		? "You've sent a lot of reports. Try again in a while."
		: "Couldn't send the report. Try again.";
}
