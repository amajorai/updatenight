import {
	isSponsorKind,
	needsEntry,
	SPONSOR_KIND_LABELS,
} from "@updatenight/config/sponsor-plans";
import type { ToolChoice } from "@updatenight/ui/components/tool-combobox";
import { apiErrorText } from "@/src/lib/sponsor-checkout";

/** What the sponsor fills in. */
export interface FormState {
	adCopy: string;
	companyName: string;
	ctaText: string;
	ctaUrl: string;
	logoUrl: string;
	websiteUrl: string;
}

/** What was bought with the link the form was opened with. */
export interface SponsorSetup {
	/** The entry the place shows now. */
	entry: ToolChoice | null;
	kind: string | null;
	/** The details this sponsor saved before. */
	saved?: Partial<FormState>;
	slot: string;
}

export type SetupLoad =
	| { setup: SponsorSetup; state: "ready" }
	| { state: "ended" }
	| { state: "failed" }
	| { state: "loading" }
	| { state: "unknown" };

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

/** Asks the API what the link is for. Never throws. */
export async function loadSetup({
	base,
	fetcher = fetch,
	signal,
	token,
}: {
	base: string;
	fetcher?: (url: string, init?: RequestInit) => Promise<Response>;
	signal?: AbortSignal;
	token: string;
}): Promise<SetupLoad> {
	try {
		const res = await fetcher(
			`${base}/api/sponsorships/onboard?token=${encodeURIComponent(token)}`,
			{ signal }
		);
		if (res.ok) {
			return { setup: (await res.json()) as SponsorSetup, state: "ready" };
		}
		// Only the API's own words say something about the link. A plain 404
		// comes from a server that does not know this address.
		if (!(await apiErrorText(res, ""))) {
			return { state: "failed" };
		}
		if (res.status === HTTP_NOT_FOUND) {
			return { state: "unknown" };
		}
		return { state: res.status === HTTP_CONFLICT ? "ended" : "failed" };
	} catch {
		return { state: "failed" };
	}
}

/** Says which entries can be picked for the place. */
export function toolHint({ kind }: Pick<SponsorSetup, "kind">): string {
	return isSponsorKind(kind)
		? `Your place is in the list “${SPONSOR_KIND_LABELS[kind]}”, so you can only pick from that list.`
		: "Type its name and pick it from the list.";
}

/** Whether the form can be sent as it is, or still has to ask for the tool. */
export function toolMissing(
	setup: SponsorSetup,
	tool: ToolChoice | null,
	notListed: boolean
): boolean {
	return needsEntry(setup.slot) && !tool && !notListed;
}

const EMPTY_FORM: FormState = {
	adCopy: "",
	companyName: "",
	ctaText: "",
	ctaUrl: "",
	logoUrl: "",
	websiteUrl: "",
};

/** The form as it opens: what the sponsor saved before, or empty. */
export function firstForm({ saved }: Pick<SponsorSetup, "saved">): FormState {
	return { ...EMPTY_FORM, ...saved };
}

/**
 * What the form sends, trimmed. An empty field is not sent, or sent as null
 * when it was saved before, so the saved detail goes.
 */
export function sentFields(
	form: FormState,
	saved: Partial<FormState> = {}
): Partial<Record<keyof FormState, string | null>> {
	return Object.fromEntries(
		Object.entries(form).flatMap(([field, value]) => {
			const text = value.trim();
			if (text) {
				return [[field, text]];
			}
			return saved[field as keyof FormState] ? [[field, null]] : [];
		})
	);
}
