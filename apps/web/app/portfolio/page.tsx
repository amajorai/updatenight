import type { BuilderPortfolioResult } from "@updatenight/types";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortfolioStudio } from "@/src/components/community/portfolio-studio";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Your portfolio",
	description:
		"Edit your public builder profile and add projects to your portfolio.",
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
		<main className="mx-auto w-full max-w-5xl px-4 pt-7 pb-12 sm:px-6">
			<div className="mb-6">
				<p className="font-medium text-[10px] text-foreground/45 uppercase tracking-[0.14em]">
					Your studio
				</p>
				<h1 className="mt-2 font-semibold text-3xl tracking-[-0.04em] sm:text-4xl">
					A home for what you make.
				</h1>
				<p className="mt-2 max-w-2xl text-foreground/55 text-sm leading-relaxed sm:text-[15px]">
					Build a public profile, publish projects, and give teams a clear way
					to find your work.
				</p>
			</div>
			<PortfolioStudio
				defaultHandle={initialData.profile?.handle ?? defaultHandle}
				defaultName={initialData.profile?.displayName ?? defaultName}
				initialData={initialData}
			/>
		</main>
	);
}
