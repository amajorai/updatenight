/** How bad a security problem is, worst first, as GitHub rates it. */
export const ADVISORY_SEVERITIES = [
	"critical",
	"high",
	"medium",
	"low",
	"unknown",
] as const;

/** Where the affected packages are published. */
export const ADVISORY_ECOSYSTEMS = [
	"npm",
	"pip",
	"go",
	"rust",
	"actions",
	"maven",
	"nuget",
	"composer",
	"rubygems",
	"erlang",
	"pub",
	"swift",
	"other",
] as const;

/** The last page of the public list. A page after it is read as this one. */
export const ADVISORY_MAX_PAGE = 10_000;

export type AdvisorySeverity = (typeof ADVISORY_SEVERITIES)[number];
export type AdvisoryEcosystem = (typeof ADVISORY_ECOSYSTEMS)[number];

export const ADVISORY_SEVERITY_LABELS: Record<AdvisorySeverity, string> = {
	critical: "Critical",
	high: "High",
	medium: "Medium",
	low: "Low",
	unknown: "Not rated",
};

export const ADVISORY_ECOSYSTEM_LABELS: Record<AdvisoryEcosystem, string> = {
	npm: "npm",
	pip: "Python",
	go: "Go",
	rust: "Rust",
	actions: "GitHub Actions",
	maven: "Maven",
	nuget: "NuGet",
	composer: "Composer",
	rubygems: "RubyGems",
	erlang: "Erlang",
	pub: "Pub",
	swift: "Swift",
	other: "Other",
};

/** One affected package. The versions are texts as the advisory gives them. */
export interface AdvisoryPackage {
	/** Affected versions, for example "< 1.2.3". Empty when not named. */
	affected: string;
	ecosystem: AdvisoryEcosystem;
	/** The first version with the fix. Empty when there is none. */
	fixed: string;
	name: string;
}

/** A directory entry that is the affected software itself. */
export interface AdvisoryEntry {
	kind: string;
	name: string;
	slug: string;
}

/** The kinds of directory entries that an advisory can name. */
export const ADVISORY_ENTRY_KINDS = [
	"tool",
	"skill",
	"mcp",
	"component-library",
] as const;
export type AdvisoryEntryKind = (typeof ADVISORY_ENTRY_KINDS)[number];

const ADVISORY_ENTRY = /^([a-z-]+):(\S{1,200})$/;

/** Reads "tool:acme-editor", the entry filter of the list; else null. */
export function parseAdvisoryEntry(
	text: string
): { kind: AdvisoryEntryKind; slug: string } | null {
	const [, name, slug] = ADVISORY_ENTRY.exec(text) ?? [];
	const kind = ADVISORY_ENTRY_KINDS.find((known) => known === name);
	return kind && slug ? { kind, slug } : null;
}

/** A security advisory as the public list shows it. */
export interface PublicSecurityAdvisory {
	/** Null when no CVE number was given out for it. */
	cveId: string | null;
	entries: AdvisoryEntry[];
	/** Whether CISA lists it as used in real attacks. */
	exploited: boolean;
	/** The GitHub advisory id, for example "GHSA-xxxx-xxxx-xxxx". */
	id: string;
	packages: AdvisoryPackage[];
	publishedAt: string;
	references: string[];
	/** The CVSS score from 0 to 10, or null when it has none. */
	score: number | null;
	severity: AdvisorySeverity;
	/** The repository of the affected software, or null. */
	sourceRepo: string | null;
	summary: string;
	title: string;
	updatedAt: string;
	/** The original advisory on GitHub. */
	url: string;
}
