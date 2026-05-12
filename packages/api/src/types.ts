export interface AppVariables {
	session: unknown;
	user: {
		id: string;
		email: string;
		name?: string | null;
		role?: string;
	} | null;
}

export interface AppEnv {
	Variables: AppVariables;
}
