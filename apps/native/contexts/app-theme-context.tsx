import * as SecureStore from "expo-secure-store";
import type React from "react";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { Uniwind, useUniwind } from "uniwind";

import {
	parseThemePreference,
	THEME_PREFERENCE_KEY,
	type ThemePreference,
} from "@/lib/theme";

interface AppThemeContextType {
	isDark: boolean;
	/** What the person picked under Appearance. */
	preference: ThemePreference;
	setPreference: (preference: ThemePreference) => void;
}

const AppThemeContext = createContext<AppThemeContextType | undefined>(
	undefined,
);

async function readPreference(): Promise<ThemePreference> {
	try {
		return parseThemePreference(
			await SecureStore.getItemAsync(THEME_PREFERENCE_KEY),
		);
	} catch {
		return "system";
	}
}

export const AppThemeProvider = ({
	children,
}: {
	children: React.ReactNode;
}) => {
	const { theme } = useUniwind();
	const [preference, setPreferenceState] = useState<ThemePreference>("system");

	// The choice outlives the app: read it back once on start.
	useEffect(() => {
		let active = true;
		readPreference().then((stored) => {
			if (active) {
				setPreferenceState(stored);
				Uniwind.setTheme(stored);
			}
		});
		return () => {
			active = false;
		};
	}, []);

	const setPreference = useCallback((next: ThemePreference) => {
		setPreferenceState(next);
		Uniwind.setTheme(next);
		SecureStore.setItemAsync(THEME_PREFERENCE_KEY, next).catch(() => {
			// The look still changes for this run when the phone cannot keep it.
		});
	}, []);

	const value = useMemo(
		() => ({ isDark: theme === "dark", preference, setPreference }),
		[theme, preference, setPreference],
	);

	return (
		<AppThemeContext.Provider value={value}>
			{children}
		</AppThemeContext.Provider>
	);
};

export function useAppTheme() {
	const context = useContext(AppThemeContext);
	if (!context) {
		throw new Error("useAppTheme must be used within AppThemeProvider");
	}
	return context;
}
