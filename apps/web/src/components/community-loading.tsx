"use client";

import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import {
	PRIMARY_ACTION,
	RULED,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	NetworkLayout,
	type NetworkSection,
} from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { PanelButtonRoom } from "@/src/components/route-loading";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { PillsSample } from "@/src/components/skeletons/samples";
import { StacksHeader } from "@/src/components/stacks/stacks-header";
import { placeName } from "@/src/lib/names";

/**
 * What the lists of the community menu show while they load, as in
 * route-loading.tsx: the heading, which is known, and skeletons in the layout
 * of the list. The other pages keep theirs there.
 */

const CARD_COLUMNS = "grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2";

/** The room every list stands in: a screen tall, with its heading. */
function ListLoading({
	active,
	children,
	header,
	label,
}: {
	active: NetworkSection;
	children: ReactNode;
	header: ReactNode;
	label: string;
}) {
	return (
		<div className="min-h-svh">
			<NetworkLayout active={active}>
				<PanelButtonRoom />
				{header}
				<ContentSkeleton label={label}>{children}</ContentSkeleton>
			</NetworkLayout>
		</div>
	);
}

/** The search field of a list with its button beside it. */
function SearchSample() {
	return (
		<div className="mt-8 flex gap-2">
			<div className="h-10 min-w-0 flex-1 rounded-full bg-frame" />
			<div className="inline-flex h-10 items-center rounded-full bg-frame px-4 text-[14px]">
				Search
			</div>
		</div>
	);
}

/** The search of the projects: one row, and three on a phone. */
function ProjectSearchSample() {
	return (
		<div className="mt-8 flex flex-col gap-2 sm:flex-row">
			<div className="h-10 min-w-0 shrink-0 rounded-full bg-frame sm:flex-1" />
			<div className="h-9 w-[149px] rounded-3xl bg-frame" />
			<div className="inline-flex h-10 items-center justify-center rounded-full bg-frame px-4 text-[14px]">
				Search
			</div>
		</div>
	);
}

/** The heading over the cards of a list. */
function ListTitleSample({ children }: { children: string }) {
	return <p className={cn(SECTION_TITLE, "mt-10")}>{children}</p>;
}

/** A card of a project or a challenge: the picture and three lines. */
function PictureCardSample() {
	return (
		<div className="flex flex-col">
			<div className={CARD_PICTURE} />
			<p className="px-0.5 pt-3 font-medium text-[15.5px] leading-snug">
				Name of the project
			</p>
			<p className="mt-1 line-clamp-2 px-0.5 text-[13.5px] leading-relaxed">
				One plain sentence that says what it is and who it is for, over two
				lines on most of the cards.
			</p>
			<p className="mt-1.5 px-0.5 text-[12.5px]">by Name of the person</p>
		</div>
	);
}

/** Launches: today's projects as ruled rows. */
export function LaunchesLoading() {
	return (
		<ListLoading
			active="launches"
			header={
				<PageHeader
					actions={
						<Link className={PRIMARY_ACTION} href="/launches/new">
							Schedule a launch
						</Link>
					}
					subtitle="New projects every day. Vote for the ones you like while their day lasts."
					title={placeName("/launches")}
				/>
			}
			label="Loading the launches"
		>
			<p className={cn(SECTION_TITLE, "mt-10 mb-4")}>Today</p>
			<div className={cn(RULED, "divide-y divide-border")}>
				<Repeat count={5}>
					{(index) => (
						<div
							className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5"
							key={index}
						>
							<div className="size-11 shrink-0 rounded-[22%] bg-frame" />
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium text-[15px]">
									Name of the project
								</p>
								<p className="truncate text-[13.5px] leading-snug">
									One plain sentence that says what it does
								</p>
								<p className="mt-1 truncate text-[12.5px]">
									by Name of the person
								</p>
							</div>
						</div>
					)}
				</Repeat>
			</div>
		</ListLoading>
	);
}

/** Stacks: the cards of the known builders. */
export function StacksLoading() {
	return (
		<ListLoading
			active="stacks"
			header={
				<StacksHeader
					current="all"
					subtitle="What well-known builders use, and the stacks people here share. Add a whole stack to yours in one go."
				/>
			}
			label="Loading the stacks"
		>
			<p className={cn(SECTION_TITLE, "mt-10")}>Known builders</p>
			<p className="mt-1 text-[13px]">
				Gathered from their own videos, posts, talks and setup pages.
			</p>
			<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
				<Repeat count={6}>
					{(card) => (
						<div
							className="flex min-w-0 flex-col rounded-2xl bg-frame p-4 sm:p-5"
							key={card}
						>
							<div className="flex gap-1.5">
								<Repeat count={5}>
									{(logo) => (
										<div
											className="size-9 shrink-0 rounded-[22%] bg-background"
											key={logo}
										/>
									)}
								</Repeat>
							</div>
							<p className="mt-4 truncate font-medium text-[15.5px] leading-snug">
								Name of the whole stack
							</p>
							<p className="mt-1 text-[13px]">Name of the person</p>
							<p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed">
								The first words about the stack, enough to say what the person
								builds with it from day to day.
							</p>
							<p className="pt-3 text-[12.5px]">12 items, updated 3 May</p>
						</div>
					)}
				</Repeat>
			</div>
		</ListLoading>
	);
}

/** Challenges: the search, the filters and the first cards. */
export function EventsLoading() {
	return (
		<ListLoading
			active="events"
			header={<PageHeader title={placeName("/events")} />}
			label="Loading the challenges"
		>
			<SearchSample />
			<PillsSample
				className="mt-5 flex flex-wrap gap-1.5"
				labels={[
					"Upcoming",
					"Past",
					"Everything",
					"Challenges",
					"Hackathons",
					"Meetups",
				]}
			/>
			<ListTitleSample>Coming up</ListTitleSample>
			<div className={cn(CARD_COLUMNS, "mt-4")}>
				<Repeat count={4}>
					{(index) => <PictureCardSample key={index} />}
				</Repeat>
			</div>
		</ListLoading>
	);
}

/** Projects: the search, the categories and the first cards. */
export function ProjectsLoading() {
	return (
		<ListLoading
			active="projects"
			header={
				<PageHeader
					actions={
						<Link className={PRIMARY_ACTION} href="/portfolio">
							Add a project
						</Link>
					}
					subtitle="Find great projects. Get yours found."
					title={placeName("/projects")}
				/>
			}
			label="Loading the projects"
		>
			<ProjectSearchSample />
			<PillsSample
				className="mt-4 flex flex-wrap gap-1.5"
				labels={[
					"All work",
					"AI",
					"Developer tools",
					"Productivity",
					"Open source",
				]}
			/>
			<ListTitleSample>All projects</ListTitleSample>
			<div className={cn(CARD_COLUMNS, "mt-4")}>
				<Repeat count={4}>
					{(index) => <PictureCardSample key={index} />}
				</Repeat>
			</div>
		</ListLoading>
	);
}

/** People: the search, the skills and the first profiles. */
export function TalentLoading() {
	return (
		<ListLoading
			active="talent"
			header={<PageHeader title={placeName("/talent")} />}
			label="Loading the people"
		>
			<div className="mt-8 h-11 rounded-full bg-frame" />
			<PillsSample
				className="mt-3 flex flex-wrap gap-1.5"
				labels={["TypeScript", "AI", "Product design", "iOS", "Open source"]}
			/>
			<ListTitleSample>Everyone</ListTitleSample>
			<div className="mt-4 grid gap-4 sm:grid-cols-2">
				<Repeat count={6}>
					{(index) => (
						<div className="rounded-2xl bg-frame p-5" key={index}>
							<div className="flex items-center gap-3">
								<div className="size-14 shrink-0 rounded-full bg-background" />
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium text-[15.5px]">
										Name of the person
									</p>
									<p className="truncate text-[13px]">What the person does</p>
								</div>
							</div>
							<p className="mt-4 line-clamp-2 text-[13.5px] leading-relaxed">
								The first words of the profile, enough to say what the person
								builds and what they look for.
							</p>
						</div>
					)}
				</Repeat>
			</div>
		</ListLoading>
	);
}
