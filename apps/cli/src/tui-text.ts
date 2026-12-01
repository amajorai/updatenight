// Text shaping for the catalog TUI: truncation, typed keys, error lines.

export const truncate = (value: string, maximumLength: number): string => {
	if (value.length <= maximumLength) {
		return value;
	}
	return maximumLength > 1 ? `${value.slice(0, maximumLength - 1)}…` : "…";
};

export const printableCharacter = (key: {
	readonly ctrl: boolean;
	readonly meta: boolean;
	readonly name: string;
	readonly option: boolean;
	readonly shift: boolean;
}): string | null => {
	if (key.ctrl || key.meta || key.option) {
		return null;
	}
	if (key.name === "space") {
		return " ";
	}
	if (key.name.length !== 1) {
		return null;
	}
	return key.shift && /^[a-z]$/.test(key.name)
		? key.name.toUpperCase()
		: key.name;
};

export const statusMessage = (error: unknown): string =>
	error instanceof Error ? error.message : "The request failed.";
