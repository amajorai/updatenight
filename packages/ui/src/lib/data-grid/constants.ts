export const DEFAULT_ROW_HEIGHT = "short";
export const OVERSCAN = 6;
export const VIEWPORT_OFFSET = 1;
export const HORIZONTAL_PAGE_SIZE = 5;
export const SCROLL_SYNC_RETRY_COUNT = 16;
export const MIN_COLUMN_SIZE = 60;
export const MAX_COLUMN_SIZE = 800;
export const SEARCH_SHORTCUT_KEY = "f";
export const NON_NAVIGABLE_COLUMN_IDS = new Set(["select", "actions"]);

export const DOMAIN_REGEX = /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}.*)?$/;
export const TRUTHY_BOOLEANS = new Set(["true", "1", "yes", "checked"]);
export const VALID_BOOLEANS = new Set([
	"true",
	"false",
	"1",
	"0",
	"yes",
	"no",
	"checked",
	"unchecked",
]);
