import type { BuilderPortfolioResult } from "@updatenight/types";
import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PortfolioStudio } from "@/src/components/community/portfolio-studio";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
import { placeName } from "@/src/lib/names";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: placeName("/portfolio"),
	description: "Edit your public profile and add projects to your portfolio.",
};

function toHandle(value: string): string {
	const handle = value
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return handle.length >= 3 ? handle.slice(0, 24) : "builder";
}

export default async function PortfolioPage() {
	const session = await getServerSession();
	if (!session) {
		redirect("/login?redirect=%2Fportfolio");
	}

	let initialData: BuilderPortfolioResult = { profile: null, projects: [] };
	try {
		initialData = await serverFetch<BuilderPortfolioResult>(
			"/api/community/profile/self"
		);
	} catch {
		// Keep the profile editor available when the portfolio is still empty.
	}

	const defaultName = session.user.name ?? "Builder";
	const defaultHandle = toHandle(session.user.username ?? defaultName);
	return (
		<PageShell>
			<PageHeader
				actions={
					initialData.profile ? (
						<Link className={SECONDARY_ACTION} href="/portfolio/stats">
							<BarChart3 aria-hidden="true" className="size-4" />
							Stats
						</Link>
					) : undefined
				}
				className="mb-6"
				title={placeName("/portfolio")}
			/>
			<PortfolioStudio
				defaultHandle={initialData.profile?.handle ?? defaultHandle}
				defaultName={initialData.profile?.displayName ?? defaultName}
				initialData={initialData}
			/>
		</PageShell>
	);
}
