/**
 * The parts of an account's removal that this package can not do itself: they
 * need the payment provider, stored files or Discord. The API hands them over
 * when it starts (packages/api/src/lib/account-removal/remove-account.ts).
 */
export interface AccountRemovalSteps {
	/** Ends a plan that renews. Throws while it can not be ended. */
	endPlan: (userId: string) => Promise<void>;
	/** Removes files, posts and seats in other services. */
	removeLinked: (userId: string) => Promise<void>;
}

let steps: AccountRemovalSteps | undefined;

export function setAccountRemovalSteps(next: AccountRemovalSteps): void {
	steps = next;
}

/** Without the steps nothing is deleted, so nothing is left behind unseen. */
export function accountRemovalSteps(): AccountRemovalSteps {
	if (!steps) {
		throw new Error("This server can not delete an account");
	}
	return steps;
}
