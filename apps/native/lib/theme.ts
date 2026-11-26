export type ThemeName = "light" | "dark";

export function getNextTheme(currentTheme: string): ThemeName {
	return currentTheme === "light" ? "dark" : "light";
}
