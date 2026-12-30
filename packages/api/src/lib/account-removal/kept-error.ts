/**
 * Why an account is not deleted, in words an admin can act on. Any other
 * error is shown as a plain "try again".
 */
export class AccountKeptError extends Error {
	readonly status: 404 | 409;

	constructor(message: string, status: 404 | 409 = 409) {
		super(message);
		this.name = "AccountKeptError";
		this.status = status;
	}
}
