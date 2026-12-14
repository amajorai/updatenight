import type { CatalogStoreEntry } from "@updatenight/types/catalog-store";
import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { EntryFilters, Pagination } from "./api.ts";
import type { UsageGrouping } from "./usage/report.ts";

/** One parsed command line: what to run and with which settings. */
export type CliCommand =
	| { readonly command: "tui" }
	| { readonly command: "help" }
	| { readonly command: "version" }
	| { readonly command: "login" }
	| { readonly command: "logout" }
	| {
			readonly command: "search";
			readonly query: string;
			readonly filters: EntryFilters;
			readonly limit: number;
			readonly pagination: Pagination;
			readonly json: boolean;
	  }
	| {
			readonly command: "entry";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly json: boolean;
	  }
	| {
			readonly command: "news";
			readonly days: number;
			readonly limit: number;
			readonly page: number;
			readonly json: boolean;
	  }
	| {
			readonly command: "usage";
			readonly by: UsageGrouping | null;
			readonly days: number;
			readonly json: boolean;
			readonly sync: boolean;
	  }
	| {
			readonly command: "progress";
			readonly days: number;
			readonly directory: string;
			readonly json: boolean;
			readonly project: string | null;
			readonly save: boolean;
			readonly usage: boolean;
	  }
	| { readonly command: "progress-review" }
	| {
			readonly command: "item-files";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly json: boolean;
	  }
	| {
			readonly command: "add";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly directory: string;
			readonly force: boolean;
			readonly dryRun: boolean;
			readonly json: boolean;
	  }
	| {
			readonly command: "catalog-init";
			readonly entry: CatalogStoreEntry;
			readonly manifestPath: string;
	  }
	| {
			readonly command: "catalog-validate" | "catalog-list" | "catalog-status";
			readonly manifestPath: string;
			readonly json: boolean;
	  }
	| {
			readonly command: "catalog-remove";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly manifestPath: string;
	  }
	| {
			readonly command: "catalog-publish";
			readonly manifestPath: string;
			readonly title: string | undefined;
			readonly draft: boolean;
			readonly dryRun: boolean;
	  };
