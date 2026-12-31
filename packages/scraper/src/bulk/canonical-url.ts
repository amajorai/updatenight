// The rules live in @updatenight/types so the API and the database checks
// share them; the bulk pipeline keeps importing them from here.
export {
	canonicalizeUrl,
	extractUrlsFromText,
	keepableUrls,
	linkFromAnswer,
	repoLinkFromAnswer,
	type SkipReason,
	skipReasonForUrl,
} from "@updatenight/types/canonical-url";
