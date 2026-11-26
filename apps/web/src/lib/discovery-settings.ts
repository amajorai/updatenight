export const VIEW_MODES = ["carousel", "grid", "list", "masonry"] as const;

export type ViewMode = (typeof VIEW_MODES)[number];

export interface DiscoveryPreferences {
	centered: boolean;
	viewMode: ViewMode;
}

export interface PreferenceStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

type StorageProvider = () => PreferenceStorage;

function isViewMode(value: string | null): value is ViewMode {
	return VIEW_MODES.some((mode) => mode === value);
}

export function loadDiscoveryPreferences(
	storageKey: string,
	defaults: DiscoveryPreferences,
	getStorage: StorageProvider = () => window.localStorage
): DiscoveryPreferences {
	try {
		const storage = getStorage();
		const storedMode = storage.getItem(`${storageKey}ViewMode`);
		const storedCentered = storage.getItem(`${storageKey}Centered`);
		let centered = defaults.centered;
		if (storedCentered === "true") {
			centered = true;
		} else if (storedCentered === "false") {
			centered = false;
		}
		return {
			viewMode: isViewMode(storedMode) ? storedMode : defaults.viewMode,
			centered,
		};
	} catch {
		return defaults;
	}
}

export function storeDiscoveryPreferences(
	storageKey: string,
	preferences: DiscoveryPreferences,
	getStorage: StorageProvider = () => window.localStorage
): boolean {
	try {
		const storage = getStorage();
		storage.setItem(`${storageKey}ViewMode`, preferences.viewMode);
		storage.setItem(`${storageKey}Centered`, String(preferences.centered));
		return true;
	} catch {
		return false;
	}
}
