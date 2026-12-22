import type { TwoStepRefusal } from "@updatenight/config/two-step";

export interface AppVariables {
	session: unknown;
	/**
	 * The two-step rule for this request, set with the session. The staff
	 * guards ask it and refuse everything when it is missing.
	 */
	twoStepCheck?: () => Promise<TwoStepRefusal | null>;
	user: {
		id: string;
		email: string;
		name?: string | null;
		username?: string | null;
		image?: string | null;
		role?: string;
	} | null;
}

export interface AppEnv {
	Variables: AppVariables;
}
