import type { PublicBuilderProfile } from "@updatenight/types";

/**
 * The state of a person's page in its address, so a reload, a shared link
 * and Back and Forward all land on the same tab and sheet: `?tab=` for the
 * tab (Projects without it) and `?sheet=` for the owner's open sheet.
 */

export const PERSON_TABS = [
	"projects",
	"posts",
	"articles",
	"todos",
	"replies",
] as const;
export type PersonTab = (typeof PERSON_TABS)[number];

export const PERSON_SHEETS = ["edit", "import", "project"] as const;
export type PersonSheet = (typeof PERSON_SHEETS)[number];

/**
 * The address of your own page before you have a profile. Handles are at
 * least 3 characters, so no one can hold it.
 */
export const OWN_DRAFT_HANDLE = "me";

/** Your own page with the profile editor open, whoever asks. */
export const PROFILE_EDITOR = "/portfolio?sheet=edit";

const NOT_HANDLE = /[^a-z0-9_-]+/g;
const EDGE_MARKS = /^[-_]+|[-_]+$/g;

/**
 * A handle made from a username or a name for a first profile: lowercase,
 * runs of other characters as one dash, no dash at either end, 3 to 24
 * characters. The server checks it again when the profile is saved.
 */
export function suggestHandle(value: string): string {
	const handle = value
		.toLowerCase()
		.replace(NOT_HANDLE, "-")
		.slice(0, 24)
		.replace(EDGE_MARKS, "");
	return handle.length >= 3 ? handle : "builder";
}

type Param = string | string[] | null | undefined;

function first(value: Param): string | undefined {
	return Array.isArray(value) ? value[0] : (value ?? undefined);
}

/** The tab of `?tab=`, Projects for anything else. */
export function personTabOf(value: Param): PersonTab {
	const tab = first(value);
	return PERSON_TABS.find((known) => known === tab) ?? "projects";
}

/** The sheet of `?sheet=`, null for none or anything else. */
export function personSheetOf(value: Param): PersonSheet | null {
	const sheet = first(value);
	return PERSON_SHEETS.find((known) => known === sheet) ?? null;
}

/** The query of a person's page, without the defaults. */
export function personQuery(state: {
	sheet?: PersonSheet | null;
	tab?: PersonTab;
}): string {
	const query = new URLSearchParams();
	if (state.tab && state.tab !== "projects") {
		query.set("tab", state.tab);
	}
	if (state.sheet) {
		query.set("sheet", state.sheet);
	}
	const text = query.toString();
	return text ? `?${text}` : "";
}

/** A person's page, with its tab and sheet. */
export function personPagePath(
	handle: string,
	state: { sheet?: PersonSheet | null; tab?: PersonTab } = {}
): string {
	return `/people/${encodeURIComponent(handle)}${personQuery(state)}`;
}

/**
 * Where `/profile` and `/portfolio` send you: sign in first, then your own
 * page with the tab and sheet asked for, or, with no profile yet, your page
 * to be with the Edit sheet open, or the import when that was asked for. When
 * the profile could not be read, `/people/me` tries again and says so if that
 * fails too; no sheet opens there by itself.
 */
export function ownProfileTarget({
	from,
	handle,
	search,
	signedIn,
}: {
	/** The path asked for, to come back to after signing in. */
	from: string;
	/** Null without a profile, undefined when it could not be read. */
	handle: string | null | undefined;
	search: URLSearchParams;
	signedIn: boolean;
}): string {
	const tab = personTabOf(search.get("tab"));
	const sheet = personSheetOf(search.get("sheet"));
	if (!signedIn) {
		return `/login?redirect=${encodeURIComponent(from + personQuery({ sheet, tab }))}`;
	}
	if (handle === undefined) {
		return personPagePath(OWN_DRAFT_HANDLE, { sheet, tab });
	}
	if (!handle) {
		return personPagePath(OWN_DRAFT_HANDLE, {
			sheet: sheet === "import" ? sheet : "edit",
			tab,
		});
	}
	return personPagePath(handle, { sheet, tab });
}

/** The fields the profile form sends, from a saved profile. */
export function profileInput(
	profile: PublicBuilderProfile,
	changes: Partial<PublicBuilderProfile> = {}
) {
	const next = { ...profile, ...changes };
	return {
		accountType: next.accountType,
		bio: next.bio,
		displayName: next.displayName,
		handle: next.handle,
		headline: next.headline,
		isPublic: next.isPublic,
		location: next.location,
		// Kept with every save, or saving anything else would take them off the map.
		mapPlace: next.mapPlace ?? "",
		onMap: next.onMap === true,
		openToWork: next.openToWork,
		skills: next.skills,
		websiteUrl: next.websiteUrl || undefined,
	};
}

export type ProfileInput = ReturnType<typeof profileInput>;
