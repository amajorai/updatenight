"use client";

import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import { cn } from "@updatenight/ui/lib/utils";
import { useSearchParams } from "next/navigation";
import {
	PublisherKindFilter,
	publisherKind,
} from "@/app/publishers/(list)/publisher-kind-filter";
import { FeedSampleRows } from "@/src/components/community/feed-live/feed-skeleton";
import { DirectoryTypeRowLoading } from "@/src/components/directory/directory-type-row";
import { EYEBROW } from "@/src/components/gallery/gallery-classes";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP, PageShell } from "@/src/components/page-shell";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import {
	EntryCardSample,
	EntryGridSample,
	NewsCardSample,
	PillsSample,
} from "@/src/components/skeletons/samples";
import { parseDirectoryType } from "@/src/lib/directory";

/**
 * What each page shows while its content is on the way: the heading, which is
 * known, and skeletons laid out with the classes of the page. Every one is a
 * screen tall, so the footer is never in view and then pushed down.
 */

/** The columns of the Directory's list. */
export const DIRECTORY_COLUMNS =
	"grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/** The room of the button that opens the right panel on phones. */
export function PanelButtonRoom() {
	return (
		<div aria-hidden="true" className="-mt-5 mb-2 flex justify-end sm:hidden">
			<div className="size-10 rounded-full bg-frame" />
		</div>
	);
}

/** The home feed: its tabs and the first rows. */
export function HomeLoading() {
	return (
		<div className="min-h-svh">
			<NetworkLayout active="home">
				<PanelButtonRoom />
				<ContentSkeleton label="Loading the feed">
					<div className="inline-flex items-center gap-1 rounded-full bg-frame p-1 font-medium text-[14px]">
						<p className="inline-flex h-8 items-center px-3.5">Recent</p>
						<p className="inline-flex h-8 items-center px-3.5">Trending</p>
						<p className="inline-flex h-8 items-center px-3.5">For you</p>
					</div>
					<div className="-mx-2 mt-5 sm:mx-0">
						<FeedSampleRows rows={6} />
					</div>
				</ContentSkeleton>
			</NetworkLayout>
		</div>
	);
}

/** The News page: its filters, the top story and the first cards. */
export function NewsLoading() {
	return (
		<PageShell className="min-h-svh">
			<PageHeader className="mb-7" title="News" />
			<ContentSkeleton label="Loading the news">
				<div className="mb-8 flex gap-1.5 overflow-hidden">
					<PillsSample
						className="flex gap-1.5"
						labels={["All news", "Models"]}
					/>
					<PillsSample
						className="hidden gap-1.5 sm:flex"
						labels={["Launches", "Coding tools", "Research"]}
					/>
				</div>
				<div className="mb-12">
					<div className="grid items-center gap-5 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-10">
						<div className={cn(CARD_PICTURE, "md:rounded-3xl")} />
						<div className="flex flex-col justify-center px-0.5">
							<p className={EYEBROW}>Top story</p>
							<p className="mt-3 font-display text-[30px] leading-[1.05] tracking-[-0.01em] sm:text-[40px]">
								The headline of the top story over two or three lines
							</p>
							<p className="mt-4 line-clamp-4 text-[15px] leading-relaxed">
								The first words of the story, enough to say what happened, who
								it is about and why it matters to people who build things with
								these tools every day.
							</p>
							<p className="mt-6 text-[12.5px]">Name of the outlet, 3h ago</p>
						</div>
					</div>
					<div className="mt-5 h-8" />
				</div>
				<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
					<Repeat count={6}>{(index) => <NewsCardSample key={index} />}</Repeat>
				</div>
			</ContentSkeleton>
		</PageShell>
	);
}

/** One story: who and when, the headline, the picture and the summary. */
export function NewsItemLoading() {
	return (
		<div className="min-h-svh">
			<NetworkLayout active="home">
				<ContentSkeleton className="max-w-[680px]" label="Loading the story">
					<div className="flex h-9 items-center gap-2">
						<div className="-ml-2 flex size-9 shrink-0 items-center justify-center">
							<div className="size-[18px] rounded-full bg-frame" />
						</div>
						<p className="text-[14px] leading-5">Name of the outlet, 3h ago</p>
					</div>
					<p className="mt-2 font-semibold text-[26px] leading-[1.2] tracking-[-0.01em] sm:text-[30px]">
						The headline of the story, which usually runs on to a second line
					</p>
					<div className="mt-4 aspect-[40/21] rounded-2xl bg-frame" />
					<p className="mt-4 text-[16.5px] leading-relaxed">
						The first words of the story, enough to say what happened, who it is
						about and why it matters to people who build things with these tools
						every day. The rest is at the outlet.
					</p>
					<div className="mt-5 inline-flex h-9 items-center rounded-full bg-frame px-4 text-[13.5px]">
						Read it at the outlet
					</div>
				</ContentSkeleton>
			</NetworkLayout>
		</div>
	);
}

/** The list of any type of the Directory while it is read. */
export function DirectoryListSample() {
	return (
		<ContentSkeleton label="Loading the directory">
			<div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-3">
				<p className="mr-auto text-[13.5px]">Number of entries</p>
				<div className="inline-flex h-10 items-center rounded-full bg-frame px-4 text-[13.5px]">
					Newest first
				</div>
			</div>
			<EntryGridSample className={DIRECTORY_COLUMNS} count={8} />
		</ContentSkeleton>
	);
}

/**
 * The filters and the list of the Directory on their way. The types are known,
 * so their row is the real one and a slide from one to another goes on here.
 */
export function DirectoryTypeLoading() {
	const params = useSearchParams();
	const type = parseDirectoryType(params.get("type") ?? undefined);
	return (
		<>
			<div className="mb-8 space-y-4">
				<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
					<DirectoryTypeRowLoading />
					<div className="h-10 w-full rounded-full bg-frame lg:max-w-sm" />
				</div>
				<ContentSkeleton label="Loading the categories">
					<PillsSample className="flex sm:hidden" labels={["Categories"]} />
					<div className="hidden gap-1.5 text-[13px] sm:flex">
						{["All categories", "Design", "Databases", "Deploy", "Testing"].map(
							(label) => (
								<div
									className="inline-flex h-8 items-center rounded-full bg-frame px-3.5"
									key={label}
								>
									{label}
								</div>
							)
						)}
					</div>
				</ContentSkeleton>
			</div>
			<TabSlide name="directory" peek={<DirectoryListSample />} value={type.id}>
				<DirectoryListSample />
			</TabSlide>
		</>
	);
}

/** A list of the Directory: its filters, the count and the first cards. */
export function DirectoryListLoading() {
	const params = useSearchParams();
	const type = parseDirectoryType(params.get("type") ?? undefined);
	return (
		<div
			className={`relative ${PAGE_FRAME} ${PAGE_TOP} min-h-svh pb-20`}
			data-swipe-tabs=""
		>
			<PageHeader
				className="mb-8"
				title={type.id === "all" ? "Directory" : type.label}
			/>
			<DirectoryTypeLoading />
		</div>
	);
}

/** Search: the field and the first results. */
export function SearchLoading() {
	return (
		<PageShell className="min-h-svh">
			<ContentSkeleton label="Loading the results">
				<div className="mb-2 flex gap-2">
					<div className="h-11 flex-1 rounded-3xl bg-frame" />
					<div className="inline-flex h-10 items-center rounded-full bg-frame px-4 text-sm">
						Search
					</div>
				</div>
				<p className="mb-8 text-xs">Number of results</p>
				<EntryGridSample
					className="grid-cols-1 gap-4 lg:grid-cols-3 min-[480px]:grid-cols-2"
					count={6}
				/>
			</ContentSkeleton>
		</PageShell>
	);
}

/** The usual row of publishers while it is read. */
export function PublishersSample() {
	return (
		<ContentSkeleton label="Loading the publishers">
			<div className="mb-10 flex gap-4 overflow-hidden pb-3">
				<Repeat count={4}>
					{(index) => (
						<div className="w-[80vw] max-w-80 shrink-0 sm:w-80" key={index}>
							<EntryCardSample />
						</div>
					)}
				</Repeat>
			</div>
		</ContentSkeleton>
	);
}

/** Publishers: the two lists and the first cards of the usual row. */
export function PublishersLoading() {
	const kind = publisherKind(useSearchParams().get("kind") ?? undefined);
	return (
		<PageShell className="min-h-svh pb-16">
			{/* The room of the view switch, which the page draws. */}
			<div className="hidden h-10 sm:block" />
			<PageHeader className="mb-6" title="Publishers" />
			<div data-swipe-tabs="">
				<PublisherKindFilter active={kind} />
				<TabSlide name="publishers" peek={<PublishersSample />} value={kind}>
					<PublishersSample />
				</TabSlide>
			</div>
		</PageShell>
	);
}
