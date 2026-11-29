import { isComponentSlug } from "@updatenight/types/component-library";
import { titleFromSlug } from "../component-libraries.ts";

const CAMEL_BOUNDARY_RE = /([a-z0-9])([A-Z])/g;
const ACRONYM_BOUNDARY_RE = /([A-Z]+)([A-Z][a-z])/g;
const COMBINING_MARKS_RE = /[̀-ͯ]/g;
const NON_SLUG_RE = /[^a-z0-9]+/g;
const SLUG_EDGES_RE = /^-+|-+$/g;
const MAX_SLUG_LENGTH = 80;

/**
 * Pages and files that sit next to components but are not components:
 * docs pages under the same path prefix, helpers and entry files.
 */
const NON_COMPONENT_SLUGS = new Set([
	"all",
	"changelog",
	"cli",
	"components",
	"contributing",
	"dark-mode",
	"docs",
	"getting-started",
	"index",
	"installation",
	"introduction",
	"lib",
	"license",
	"overview",
	"page",
	"readme",
	"setup",
	"theming",
	"types",
	"usage",
	"utils",
]);

/** Demo, example and test slugs, also numbered variants such as `card-demo-2`. */
const NON_COMPONENT_SUFFIX_RE = /-(?:demo|example|examples|test)(?:-\d+)?$/;

/** A component slug from a registry name, file name or URL segment. */
export function toComponentSlug(value: string): string | undefined {
	const slug = value
		.replace(ACRONYM_BOUNDARY_RE, "$1-$2")
		.replace(CAMEL_BOUNDARY_RE, "$1-$2")
		.normalize("NFKD")
		.replace(COMBINING_MARKS_RE, "")
		.toLowerCase()
		.replace(NON_SLUG_RE, "-")
		.replace(SLUG_EDGES_RE, "")
		.slice(0, MAX_SLUG_LENGTH)
		.replace(SLUG_EDGES_RE, "");
	return slug && isComponentSlug(slug) ? slug : undefined;
}

/** Whether a slug names a docs page, helper or demo instead of a component. */
export function isSkippedComponentSlug(slug: string): boolean {
	return NON_COMPONENT_SLUGS.has(slug) || NON_COMPONENT_SUFFIX_RE.test(slug);
}

/** A readable component name from its slug, for sources without a title. */
export function nameFromSlug(slug: string): string {
	return titleFromSlug(slug);
}
