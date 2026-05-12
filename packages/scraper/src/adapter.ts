import type { EntryDraft, RawCandidate } from "@updatenight/types";

export interface SourceAdapter {
	discover: (input: unknown) => Promise<RawCandidate[]>;
	normalize: (candidate: RawCandidate) => Promise<EntryDraft>;
}
