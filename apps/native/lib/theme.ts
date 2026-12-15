export type ThemeName = "light" | "dark";

/** What the person picked under Appearance: follow the phone, or one look. */
export type ThemePreference = "system" | ThemeName;

export const THEME_PREFERENCES: readonly ThemePreference[] = [
	"system",
	"light",
	"dark",
];

export const THEME_PREFERENCE_LABELS: Record<ThemePreference, string> = {
	system: "System",
	light: "Light",
	dark: "Dark",
};

/** The key the choice is kept under on the phone. */
export const THEME_PREFERENCE_KEY = "updatenight_theme";

/** A stored choice, or "system" for anything unknown or missing. */
export function parseThemePreference(
	value: string | null | undefined,
): ThemePreference {
	return value === "light" || value === "dark" ? value : "system";
}
