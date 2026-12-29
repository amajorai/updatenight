"use client";

import type { PublicBuilderProfile } from "@updatenight/types";
import type {
	ImportProjectsResult,
	ProfileImportResult,
	ProfileImportStatus,
} from "@updatenight/types/profile-import";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiGet, apiPost, apiPut, apiUpload } from "@/src/lib/api";
import type { ProfileInput } from "@/src/lib/person-page";
import {
	addSuggestions,
	chosenCount,
	chosenProjects,
	type ImportDraft,
	type ImportSource,
	importedProfile,
	linksProblem,
	missingText,
	NO_SUGGESTIONS,
	type OwnProfileAnswer,
	PROFILE_IMPORT_API,
	projectBody,
	readErrorText,
	type Suggestions,
	saveErrorText,
	withStates,
} from "@/src/lib/profile-import";

/** What a source said last, under its own field. */
export interface SourceNote {
	isProblem: boolean;
	source: ImportSource;
	text: string;
}

/** When the status can not load, the sources that need none of it stay. */
const PLAIN_STATUS: ProfileImportStatus = {
	github: { linked: false },
	resume: false,
};

function noteOf(source: ImportSource, found: ProfileImportResult): SourceNote {
	const isEmpty = found.fields.length + found.projects.length === 0;
	const failed = found.failed ?? [];
	if (failed.length > 0) {
		return {
			isProblem: true,
			source,
			text: `We could not read ${failed.join(", ")}. Some sites do not allow it.`,
		};
	}
	return {
		isProblem: false,
		source,
		text: isEmpty
			? "There was nothing to fill in from here."
			: "Done. Pick what to keep below.",
	};
}

/**
 * The state of one import: reading sources, choosing suggestions and saving
 * the chosen ones. Reading stores nothing on the server.
 */
export function useProfileImport({
	getBase,
	profile,
}: {
	/** The profile as it is now, asked when the first source is read. */
	getBase: () => ProfileInput;
	/** Null before the member has saved a profile. */
	profile: PublicBuilderProfile | null;
}) {
	const [status, setStatus] = useState<ProfileImportStatus | null>(null);
	const [reading, setReading] = useState<ImportSource | null>(null);
	const [note, setNote] = useState<SourceNote | null>(null);
	const [base, setBase] = useState<ProfileInput | null>(null);
	const [draft, setDraft] = useState<ImportDraft>({
		handle: "",
		isPublic: true,
	});
	const [suggestions, setSuggestions] = useState<Suggestions>(NO_SUGGESTIONS);
	const [saving, setSaving] = useState(false);
	const [saveProblem, setSaveProblem] = useState<string | null>(null);
	/** A first profile was made here, so a second try may write over it. */
	const madeProfile = useRef(false);

	useEffect(() => {
		let live = true;
		apiGet<ProfileImportStatus>(PROFILE_IMPORT_API)
			.catch(() => PLAIN_STATUS)
			.then((answer) => {
				if (live) {
					setStatus(answer);
				}
			});
		return () => {
			live = false;
		};
	}, []);

	async function read(
		source: ImportSource,
		request: () => Promise<ProfileImportResult>
	) {
		if (reading) {
			return;
		}
		setReading(source);
		setNote(null);
		try {
			const found = await request();
			const now = base ?? getBase();
			if (!base) {
				setBase(now);
				setDraft({ handle: now.handle, isPublic: now.isPublic });
			}
			setSuggestions((listed) => addSuggestions(listed, found, now));
			setNote(noteOf(source, found));
		} catch (error) {
			setNote({
				isProblem: true,
				source,
				text: readErrorText(source, error),
			});
		} finally {
			setReading(null);
		}
	}

	/** Without a name: the GitHub account the member signs in with. */
	function readGithub(username?: string) {
		return read("github", () =>
			apiPost(
				`${PROFILE_IMPORT_API}/github`,
				username === undefined ? {} : { username }
			)
		);
	}

	async function readLinks(links: string[]) {
		const text = linksProblem(links);
		if (text) {
			setNote({ isProblem: true, source: "links", text });
			return;
		}
		await read("links", () =>
			apiPost(`${PROFILE_IMPORT_API}/links`, { links })
		);
	}

	function readResume(file: File) {
		return read("resume", () =>
			apiUpload(`${PROFILE_IMPORT_API}/resume`, "file", file)
		);
	}

	async function saveProfile(
		input: ProfileInput
	): Promise<PublicBuilderProfile | null> {
		try {
			if (!(profile || madeProfile.current)) {
				// The page may have loaded before a profile was made elsewhere, or
				// without it. A first save must never write over that one.
				const own = await apiGet<OwnProfileAnswer>(
					"/api/community/profile/self"
				);
				if (own.profile) {
					setSaveProblem(
						"You already have a profile. Reload the page to import into it."
					);
					return null;
				}
			}
			const saved = await apiPut<PublicBuilderProfile>(
				"/api/community/profile/self",
				input
			);
			madeProfile.current = true;
			return saved;
		} catch (error) {
			setSaveProblem(saveErrorText("profile", error));
			return null;
		}
	}

	/** Adds the chosen projects. False when some of them are still to do. */
	async function saveProjects(): Promise<boolean> {
		const sent = chosenProjects(suggestions);
		if (sent.length === 0) {
			return true;
		}
		try {
			const { states } = await apiPost<ImportProjectsResult>(
				`${PROFILE_IMPORT_API}/projects`,
				{ projects: sent.map(projectBody) }
			);
			setSuggestions((listed) => withStates(listed, sent, states));
			const later = states.filter((state) => state === "later").length;
			if (later > 0) {
				setSaveProblem(
					`Your profile is saved. ${later} of ${sent.length} projects were not added, because you can add 10 an hour. Try again later.`
				);
				return false;
			}
			return true;
		} catch (error) {
			setSaveProblem(saveErrorText("projects", error));
			return false;
		}
	}

	/**
	 * Saves the chosen suggestions. Null when nothing was saved; `complete` is
	 * false when the profile was saved and some projects were not.
	 */
	async function save(): Promise<{
		complete: boolean;
		profile: PublicBuilderProfile;
	} | null> {
		if (saving || !base) {
			return null;
		}
		const missing = missingText(suggestions, draft);
		setSaveProblem(missing);
		if (missing) {
			return null;
		}
		setSaving(true);
		try {
			const saved = await saveProfile(
				importedProfile(base, suggestions, draft)
			);
			if (!saved) {
				return null;
			}
			const complete = saved.isPublic ? await saveProjects() : true;
			if (complete) {
				toast.success("Your profile is saved");
			}
			return { complete, profile: saved };
		} finally {
			setSaving(false);
		}
	}

	return {
		/** Null until a source was read. */
		base,
		count: chosenCount(suggestions, draft.isPublic),
		draft,
		isNew: profile === null,
		note,
		readGithub,
		reading,
		readLinks,
		readResume,
		save,
		saveProblem,
		saving,
		setDraft,
		setSuggestions,
		status,
		suggestions,
	};
}

export type ProfileImport = ReturnType<typeof useProfileImport>;
