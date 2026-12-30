import type { BuilderPortfolioResult } from "@updatenight/types";
import type {
	LaunchDaysResult,
	OwnLaunchesResult,
} from "@updatenight/types/launches";
import { FolderKanban } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/src/components/community/empty-state";
import { RailNote } from "@/src/components/community/rail-note";
import {
	PANEL,
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { isOpenLaunch } from "@/src/components/launches/launch-days";
import { LaunchForm } from "@/src/components/launches/launch-form";
import { OwnLaunches } from "@/src/components/launches/own-launches";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	title: "Schedule a launch",
	description: "Pick a project and the day it launches.",
	robots: NO_INDEX,
};

const NEW_LAUNCH_PATH = "/launches/new";

function NewLaunchRail() {
	return (
		<RailNote
			href="/launches"
			linkLabel="See today's launches"
			title="How a launch works"
		>
			Your project is on the launch page for one day, and members vote for it.
			The most votes come first. You can move or cancel it before that day.
		</RailNote>
	);
}

/** The form, or the one thing that is missing before it can be used. */
function LaunchStart({
	days,
	launches,
	portfolio,
	projectId,
}: {
	days: LaunchDaysResult;
	launches: OwnLaunchesResult["launches"];
	portfolio: BuilderPortfolioResult;
	projectId?: string;
}) {
	const { profile, projects } = portfolio;
	if (!profile || projects.length === 0) {
		return (
			<EmptyState
				actionHref="/portfolio"
				actionLabel="Add a project"
				description="A launch shows one of your projects, so add it first."
				icon={FolderKanban}
				title="Add your project first"
			/>
		);
	}
	if (!profile.isPublic) {
		return (
			<EmptyState
				actionHref="/portfolio"
				actionLabel="Open your profile"
				description="Your projects are hidden while your profile is. Make it public to launch."
				icon={FolderKanban}
				title="Your profile is hidden"
			/>
		);
	}
	const busy = new Set(
		launches
			.filter((launch) => isOpenLaunch(launch, days.today))
			.map((launch) => launch.projectId)
	);
	const ready = projects.filter((project) => !busy.has(project.id));
	if (ready.length === 0) {
		return (
			<p className={`${PANEL} text-[14px] text-foreground/60`}>
				Each of your projects has a launch already. You can move or cancel it
				below, or launch again after its day.
			</p>
		);
	}
	return (
		<LaunchForm
			days={days.days}
			initialProjectId={projectId}
			paid={days.paid}
			projects={ready.map(({ id, title }) => ({ id, title }))}
		/>
	);
}

export default async function NewLaunchPage({
	searchParams,
}: {
	searchParams: Promise<{ paid?: string; project?: string | string[] }>;
}) {
	const [{ paid, project }, session] = await Promise.all([
		searchParams,
		getServerSession(),
	]);
	const projectId = typeof project === "string" ? project : undefined;
	if (!session?.user) {
		const path = projectId
			? `${NEW_LAUNCH_PATH}?project=${encodeURIComponent(projectId)}`
			: NEW_LAUNCH_PATH;
		redirect(`/login?redirect=${encodeURIComponent(path)}`);
	}
	const [portfolio, days, { launches }] = await Promise.all([
		serverFetch<BuilderPortfolioResult>("/api/community/profile/self"),
		serverFetch<LaunchDaysResult>("/api/launches/days"),
		serverFetch<OwnLaunchesResult>("/api/launches/mine"),
	]);
	const waiting = launches.some((launch) => launch.status === "held");

	return (
		<NetworkLayout active="launches" rightRail={<NewLaunchRail />}>
			<PageHeader
				breadcrumbs={
					<Link className={QUIET_LINK} href="/launches">
						Launches
					</Link>
				}
				subtitle="Ship in public. Get found. Pick a project and the day it launches."
				title="Schedule a launch"
			/>
			{paid === "1" && waiting && (
				<p
					className={`${PANEL} mt-8 text-[14px] text-foreground/70`}
					role="status"
				>
					Thank you. Your launch is on the calendar as soon as the payment is
					confirmed, usually within a minute.{" "}
					<a className="underline" href={`${NEW_LAUNCH_PATH}?paid=1`}>
						Check again
					</a>
				</p>
			)}
			<div className="mt-8">
				<LaunchStart
					days={days}
					launches={launches}
					portfolio={portfolio}
					projectId={projectId}
				/>
			</div>
			{launches.length > 0 && (
				<section className="mt-10">
					<h2 className={`${SECTION_TITLE} mb-4`}>Your launches</h2>
					<OwnLaunches
						days={days.days}
						launches={launches}
						today={days.today}
					/>
				</section>
			)}
		</NetworkLayout>
	);
}
