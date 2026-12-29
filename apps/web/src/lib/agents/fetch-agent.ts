import {
	type EntryDetail,
	fetchEntryDetail,
} from "@/src/lib/fetch-entry-detail";
import { isAgentSlug } from "./registry";

/** The tool entry of an agent, or null for a slug that is not one. */
export async function fetchAgent(slug: string): Promise<EntryDetail | null> {
	return isAgentSlug(slug) ? await fetchEntryDetail("tool", slug) : null;
}
