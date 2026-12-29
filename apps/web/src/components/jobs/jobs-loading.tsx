"use client";

import { PANEL } from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { PillsSample } from "@/src/components/skeletons/samples";

const CARDS = 4;

/** One job card on its way. */
export function JobCardSample() {
	return (
		<div className={`${PANEL} flex gap-4`}>
			<div className="size-11 shrink-0 rounded-[12px] bg-background" />
			<div className="min-w-0 flex-1">
				<p className="font-medium text-[16px] leading-6">
					The title of a job here
				</p>
				<p className="text-[13.5px]">Company example.com</p>
				<p className="mt-1.5 text-[13.5px]">Remote · Full time</p>
				<PillsSample
					className="mt-3 flex flex-wrap gap-1.5"
					labels={["React", "Postgres", "Go"]}
				/>
			</div>
		</div>
	);
}

/** The job board on its way: the heading, the filters and the first jobs. */
export function JobsLoading() {
	return (
		<NetworkLayout active="jobs">
			<ContentSkeleton className="min-h-svh" label="Loading the jobs">
				<p className="font-display text-[40px] leading-none sm:text-[52px]">
					Jobs
				</p>
				<div className="mt-8 flex flex-col gap-2 sm:flex-row">
					<div className="h-11 rounded-full bg-frame sm:flex-[1.6]" />
					<div className="h-11 rounded-full bg-frame sm:flex-1" />
					<div className="h-11 rounded-full bg-frame sm:flex-1" />
				</div>
				<PillsSample
					className="mt-3 flex flex-wrap gap-1.5"
					labels={["Any role", "Remote or not"]}
				/>
				<p className="mt-10 font-medium text-[15px]">Open jobs</p>
				<div className="mt-4 space-y-3">
					<Repeat count={CARDS}>
						{(index) => <JobCardSample key={index} />}
					</Repeat>
				</div>
			</ContentSkeleton>
		</NetworkLayout>
	);
}

/** A job page on its way: the heading, the actions and the description. */
export function JobLoading() {
	return (
		<NetworkLayout active="jobs">
			<ContentSkeleton className="min-h-svh" label="Loading the job">
				<p className="text-[13px]">Jobs</p>
				<div className="mt-6 flex items-center gap-3">
					<div className="size-12 rounded-[12px] bg-frame" />
					<p className="text-[13.5px]">Company example.com</p>
				</div>
				<p className="mt-4 font-display text-[40px] leading-none sm:text-[52px]">
					The title of a job
				</p>
				<p className="mt-3 text-[15px]">Remote · Full time</p>
				<div className="mt-6 h-10 w-36 rounded-full bg-frame" />
				<p className="mt-10 font-medium text-[15px]">About the job</p>
				<p className="mt-2.5 text-[15.5px] leading-[1.7]">
					What the team builds and what the person will do there, in a few
					sentences that run on over some lines of the page. Then what they are
					looking for and how the work is done from one day to the next.
				</p>
			</ContentSkeleton>
		</NetworkLayout>
	);
}
