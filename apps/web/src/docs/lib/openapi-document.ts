import type { OpenAPIV3_2 } from "fumadocs-openapi";

import base from "../../../openapi/base.json";
import aiChatPaths from "../../../openapi/paths/ai-chat.json";
import billingPaths from "../../../openapi/paths/billing.json";
import communityEventsPaths from "../../../openapi/paths/community-events.json";
import communityFeedPaths from "../../../openapi/paths/community-feed.json";
import communityHistoryPaths from "../../../openapi/paths/community-history.json";
import communityPeoplePaths from "../../../openapi/paths/community-people.json";
import communityProjectDomainsPaths from "../../../openapi/paths/community-project-domains.json";
import communityProjectsPaths from "../../../openapi/paths/community-projects.json";
import communityReactionsPaths from "../../../openapi/paths/community-reactions.json";
import communityThreadsPaths from "../../../openapi/paths/community-threads.json";
import entriesPaths from "../../../openapi/paths/entries.json";
import eventWebhooksPaths from "../../../openapi/paths/event-webhooks.json";
import libraryCollectionsPaths from "../../../openapi/paths/library-collections.json";
import librarySavesPaths from "../../../openapi/paths/library-saves.json";
import newsPaths from "../../../openapi/paths/news.json";
import searchPaths from "../../../openapi/paths/search.json";
import securityAdvisoriesPaths from "../../../openapi/paths/security-advisories.json";
import sponsorshipsPaths from "../../../openapi/paths/sponsorships.json";
import toolRequestsPaths from "../../../openapi/paths/tool-requests.json";
import webhooksPaths from "../../../openapi/paths/webhooks.json";
import billingSchemas from "../../../openapi/schemas/billing.json";
import builderSchemas from "../../../openapi/schemas/builders.json";
import communitySchemas from "../../../openapi/schemas/community.json";
import communityProjectSchemas from "../../../openapi/schemas/community-projects.json";
import entrySchemas from "../../../openapi/schemas/entries.json";
import entryDetailSchemas from "../../../openapi/schemas/entry-details.json";
import eventWebhookSchemas from "../../../openapi/schemas/event-webhooks.json";
import librarySchemas from "../../../openapi/schemas/library.json";
import newsSchemas from "../../../openapi/schemas/news.json";
import postHistorySchemas from "../../../openapi/schemas/post-history.json";
import postReactionSchemas from "../../../openapi/schemas/post-reactions.json";
import projectDomainSchemas from "../../../openapi/schemas/project-domain.json";
import requestSponsorshipSchemas from "../../../openapi/schemas/requests-sponsorships.json";
import commonSchemas from "../../../openapi/schemas/responses-common.json";
import searchChatSchemas from "../../../openapi/schemas/search-chat.json";
import securityAdvisoriesSchemas from "../../../openapi/schemas/security-advisories.json";

/**
 * The public REST API's OpenAPI 3.1 document, hand-written from the Hono
 * routes in packages/api and apps/server/src/ai.ts (the server has no
 * generator). Admin and internal routes are left out on purpose.
 *
 * It is kept in parts under apps/web/openapi so each file stays readable:
 * base.json (info, servers, tags, security schemes, shared responses and
 * headers), paths/ (route groups in tag order) and schemas/ (component schemas
 * by domain).
 */

type Part = Record<string, unknown>;

/** Path groups in the order the reference lists them. */
export const PATH_PARTS: readonly Part[] = [
	entriesPaths,
	searchPaths,
	aiChatPaths,
	newsPaths,
	securityAdvisoriesPaths,
	libraryCollectionsPaths,
	librarySavesPaths,
	communityFeedPaths,
	communityReactionsPaths,
	communityThreadsPaths,
	communityHistoryPaths,
	communityProjectsPaths,
	communityProjectDomainsPaths,
	communityPeoplePaths,
	communityEventsPaths,
	billingPaths,
	toolRequestsPaths,
	sponsorshipsPaths,
	eventWebhooksPaths,
	webhooksPaths,
];

export const SCHEMA_PARTS: readonly Part[] = [
	commonSchemas,
	entrySchemas,
	entryDetailSchemas,
	searchChatSchemas,
	newsSchemas,
	securityAdvisoriesSchemas,
	librarySchemas,
	communitySchemas,
	postReactionSchemas,
	postHistorySchemas,
	projectDomainSchemas,
	communityProjectSchemas,
	builderSchemas,
	billingSchemas,
	requestSponsorshipSchemas,
	eventWebhookSchemas,
];

/** One object from the parts; a key in two parts is a mistake, not an override. */
export function mergeParts(parts: readonly Part[], what: string): Part {
	const merged: Part = {};
	for (const part of parts) {
		for (const [key, value] of Object.entries(part)) {
			if (key in merged) {
				throw new Error(`OpenAPI ${what} "${key}" is defined twice`);
			}
			merged[key] = value;
		}
	}
	return merged;
}

export function assembleDocument(
	head: Part,
	pathParts: readonly Part[],
	schemaParts: readonly Part[]
): OpenAPIV3_2.Document {
	const { components, ...rest } = head;
	const shared =
		typeof components === "object" && components !== null ? components : {};
	// JSON imports widen string unions such as `type: "object"` to string, so
	// the parts cannot be typed as OpenAPI objects; fumadocs-openapi validates
	// the assembled document when it loads it. Its input type is the 3.2
	// document, a superset of 3.1 that it also reads, so the 3.1 document is
	// passed as that type.
	return {
		...rest,
		paths: mergeParts(pathParts, "path"),
		components: {
			...shared,
			schemas: mergeParts(schemaParts, "schema"),
		},
	} as unknown as OpenAPIV3_2.Document;
}

export const updatenightPublicApi = assembleDocument(
	base,
	PATH_PARTS,
	SCHEMA_PARTS
);
