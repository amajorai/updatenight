// Paths, URL patterns and UI text matched by the admin workflow browser tests.

import { createRequire } from "node:module";
import { resolve } from "node:path";

export const repositoryRoot = resolve(import.meta.dirname, "../../..");
export const webRoot = resolve(repositoryRoot, "apps/web");
export const ADMIN_EVENT_PATH = /^\/api\/admin\/events\/([^/]+)$/;
export const ADMIN_ENTRY_PATH = /^\/api\/admin\/entries\/([^/]+)$/;
export const ADMIN_ENTRY_HARD_DELETE_PATH =
	/^\/api\/admin\/entries\/([^/]+)\/hard$/;
export const ADMIN_ENTRY_PROCESS_PATH =
	/^\/api\/admin\/entries\/([^/]+)\/process$/;
export const ADMIN_ENTRY_BULK_PATH =
	/^\/api\/admin\/entries\/bulk-(process|publish|archive|hard-delete)$/;
export const ADMIN_ENTRY_UPDATE_REQUEST_LIST_PATH =
	/^\/api\/admin\/entries\/([^/]+)\/update-requests$/;
export const ADMIN_ENTRY_UPDATE_REQUEST_PATH =
	/^\/api\/admin\/entries\/_\/update-requests\/([^/]+)$/;
export const ADMIN_NEWS_ITEM_PATH = /^\/api\/admin\/news\/([^/]+)$/;
export const ADMIN_NEWS_PROCESS_PATH = /^\/api\/admin\/news\/([^/]+)\/process$/;
export const ADMIN_BRAND_ITEM_PATH = /^\/api\/admin\/brands\/([^/]+)$/;
export const PUBLIC_BRAND_ENTRIES_PATH = /^\/api\/brands\/([^/]+)\/entries$/;
export const PUBLIC_BRAND_CLAIM_PATH = /^\/api\/brands\/([^/]+)\/claim$/;
export const PUBLIC_BRAND_PATH = /^\/api\/brands\/([^/]+)$/;
export const ADMIN_USER_SESSION_LIST_PATH =
	/^\/api\/admin\/users\/([^/]+)\/sessions$/;
export const BROWSE_TOOLS_LINK = /^Tools/;
export const BROWSE_PUBLISHERS_LINK = /^Publishers/;
export const ADMIN_USER_SESSION_REVOKE_PATH =
	/^\/api\/admin\/users\/_\/sessions\/([^/]+)$/;
export const ADMIN_USER_BULK_ACTION_PATH =
	/^\/api\/admin\/users\/bulk-(delete|unban)$/;
export const ADMIN_USER_ACTION_PATH =
	/^\/api\/admin\/users\/([^/]+)\/(role|ban|unban|revoke-sessions)$/;
export const ADMIN_USER_ITEM_PATH = /^\/api\/admin\/users\/([^/]+)$/;
export const ADMIN_JOB_PATH = /^\/api\/admin\/jobs\/([^/]+)$/;
export const ADMIN_SOURCE_ACTION_PATH =
	/^\/api\/admin\/scrape\/(github|discord|telegram)-(import|trigger)$/;
export const NEWS_BULK_MUTATIONS = {
	"/api/admin/news/bulk-process": (item) => {
		item.aiProcessed = true;
	},
	"/api/admin/news/bulk-publish": (item) => {
		item.status = "published";
	},
};
export const TOOL_REQUEST_REVIEW_PATH =
	/^\/api\/tool-requests\/admin\/([^/]+)\/reviewed$/;
export const TOOL_REQUEST_DECISION_PATH =
	/^\/api\/tool-requests\/admin\/([^/]+)\/(approve|reject|reopen|draft|ai-review)$/;
export const ADMIN_CLAIM_ACTION_PATH =
	/^\/api\/admin\/brand-claims\/([^/]+)\/(approve|reject)$/;
export const PUBLIC_EVENT_DETAIL_PATH = /^\/api\/community\/events\/([^/]+)$/;
export const PUBLIC_EVENT_PARTICIPATION_PATH =
	/^\/api\/community\/events\/([^/]+)\/(join|leave)$/;
export const LIBRARY_SAVE_PATH = /^\/api\/library\/saves\/([^/]+)$/;
export const LIBRARY_COLLECTION_PATH = /^\/api\/library\/collections\/([^/]+)$/;
export const PUBLIC_ENTRY_DETAIL_PATH =
	/^\/api\/entries\/(tool|skill|mcp)\/([^/]+)$/;
export const PUBLIC_ENTRY_UPDATE_REQUEST_PATH =
	/^\/api\/entries\/(tool|skill|mcp)\/([^/]+)\/update-requests$/;
export const PUBLIC_PERSON_PATH = /^\/api\/community\/people\/([^/]+)$/;
export const COMMUNITY_POST_LIKE_PATH =
	/^\/api\/community\/feed\/([^/]+)\/like$/;
export const COMMUNITY_POST_THREAD_PATH = /^\/api\/community\/posts\/([^/]+)$/;
export const ORGANIZATION_TOOLS_PATH = /^\/api\/organizations\/([^/]+)\/tools$/;
export const ORGANIZATION_TOOL_PATH =
	/^\/api\/organizations\/([^/]+)\/tools\/([^/]+)$/;
export const ORGANIZATION_TOOL_SUBMIT_PATH =
	/^\/api\/organizations\/([^/]+)\/tools\/([^/]+)\/submit$/;
export const COMMUNITY_PROJECT_PATH = /^\/api\/community\/projects\/([^/]+)$/;
export const ORGANIZATION_LOGO_PATH = /^\/api\/organizations\/([^/]+)\/logo$/;
export const COMPONENT_LIBRARY_PATH =
	/^\/api\/entries\/component-library\/([^/]+)$/;
export const COMPONENT_DETAIL_PATH =
	/^\/api\/entries\/component\/([^/]+)\/([^/]+)$/;
export const PUBLISHER_CARD_NAME = /Example Publisher/;
export const COMPONENT_LIBRARY_LINK_NAME = /Regression UI Library/;
export const USAGE_RESET_DESCRIPTION =
	/Resets after 24h of first use\s*·\s*searches \+ AI chats/;
export const DELETE_ENTRY_CONFIRMATION = "Delete 1 entry?";
export const DELETE_BRAND_CONFIRMATION = "Delete 1 publisher?";
export const UPDATE_REQUEST_MENU_NAME = "Update requests 2";
export const UPDATE_REQUEST_SUCCESS_TEXT =
	"Thanks! We've received your request for Example tool and will review it soon.";
export const LOGIN_URL = /\/login(?:\?|$)/;
export const SORT_MENU_NAME = /^Sort(?:\s+\d+)?$/;
export const URL_MATCH_RE = /https?:\/\//g;
export const nextBin = createRequire(resolve(webRoot, "package.json")).resolve(
	"next/dist/bin/next"
);
