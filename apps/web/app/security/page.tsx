import type { PageResult } from "@updatenight/types";
import {
	type PublicSecurityAdvisory,
	parseAdvisoryEntry,
} from "@updatenight/types/security-advisories";
import type { Metadata } from "next";
import { ErrorState } from "@/src/components/error-state";
import { JsonLd } from "@/src/components/json-ld";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { SecurityFilterBar } from "@/src/components/security/security-filters";
import { SecurityList } from "@/src/components/security/security-list";
import { placeName } from "@/src/lib/names";
import {
	hasSecurityFilters,
	parseSecurityFilters,
	SECURITY_PATH,
	type SecuritySearchParams,
	securityQuery,
} from "@/src/lib/security";
import {
	hasSecurityAdvisories,
	securityListJsonLd,
} from "@/src/lib/security-data";
import { buildListMetadata } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";

interface SecurityPageProps {
	searchParams: Promise<SecuritySearchParams>;
}

const SOURCE_LINK =
	"underline underline-offset-2 transition-colors hover:text-foreground";

// Not indexed while no advisory is stored. A filtered list never is.
export async function generateMetadata({
	searchParams,
}: SecurityPageProps): Promise<Metadata> {
	return buildListMetadata(
		{
			description:
				"Recent security advisories and CVEs in open source packages: how serious they are, which versions are affected and where the fix is.",
			empty: !(await hasSecurityAdvisories()),
			path: SECURITY_PATH,
			title: placeName("/security"),
		},
		await searchParams
	);
}

/** One page of the list, or null when the API could not answer. */
async function getAdvisories(
	query: URLSearchParams
): Promise<PageResult<PublicSecurityAdvisory> | null> {
	try {
		return await serverFetch<PageResult<PublicSecurityAdvisory>>(
			`/api/security-advisories?${query.toString()}`
		);
	} catch {
		return null;
	}
}

/** What to call the entry of the filter: its name, else its address. */
function entryNameOf(
	filter: string | null,
	items: readonly PublicSecurityAdvisory[]
): string | null {
	const wanted = filter ? parseAdvisoryEntry(filter) : null;
	if (!wanted) {
		return null;
	}
	const named = items
		.flatMap(({ entries }) => entries)
		.find(({ kind, slug }) => kind === wanted.kind && slug === wanted.slug);
	return named?.name ?? wanted.slug;
}

/** Who wrote the texts. Their licence asks for the credit. */
function Sources() {
	return (
		<p className="mt-10 text-[13px] text-foreground/50 leading-5">
			Advisories come from the{" "}
			<a
				className={SOURCE_LINK}
				href="https://github.com/advisories"
				rel="noopener"
				target="_blank"
			>
				GitHub Advisory Database
			</a>{" "}
			under{" "}
			<a
				className={SOURCE_LINK}
				href="https://creativecommons.org/licenses/by/4.0/"
				rel="noopener"
				target="_blank"
			>
				CC BY 4.0
			</a>
			, shortened by us. Which ones are used in real attacks comes from the{" "}
			<a
				className={SOURCE_LINK}
				href="https://www.cisa.gov/known-exploited-vulnerabilities-catalog"
				rel="noopener"
				target="_blank"
			>
				CISA list
			</a>
			.
		</p>
	);
}

export default async function SecurityPage({
	searchParams,
}: SecurityPageProps) {
	const filters = parseSecurityFilters(await searchParams);
	const result = await getAdvisories(securityQuery(filters));
	const plain = !hasSecurityFilters(filters) && filters.page === 1;

	return (
		<PageShell width="narrow">
			<PageHeader
				subtitle="Recent security problems in open source packages, and which tools in our directory they affect."
				title={placeName("/security")}
			/>
			<div className="mt-8">
				<SecurityFilterBar
					entryName={entryNameOf(filters.entry, result?.items ?? [])}
					filters={filters}
				/>
			</div>
			{result ? (
				<SecurityList filters={filters} result={result} />
			) : (
				<div className="mt-10">
					<ErrorState description="We could not load the security incidents right now. The problem is on our side. Try again in a moment." />
				</div>
			)}
			<Sources />
			{plain && result && result.items.length > 0 && (
				<JsonLd
					data={securityListJsonLd(result.items, placeName("/security"))}
				/>
			)}
		</PageShell>
	);
}
