// Environment variables a test changes and puts back afterwards.

// Sets `name` to `value`, or removes it when `value` is undefined.
export function setEnv(name: string, value: string | undefined) {
	if (value === undefined) {
		delete process.env[name];
	} else {
		process.env[name] = value;
	}
}

// Remembers `names` as they are now; restore() puts every one of them back,
// removing those that were not set. Pass restore to afterAll or afterEach.
export function savedEnv(...names: string[]) {
	const before = names.map((name) => [name, process.env[name]] as const);
	return {
		restore: () => {
			for (const [name, value] of before) {
				setEnv(name, value);
			}
		},
	};
}
