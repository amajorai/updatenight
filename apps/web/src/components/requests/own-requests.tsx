"use client";

import { entryPagePath } from "@updatenight/types/entry-path";
import type { OwnToolRequest } from "@updatenight/types/tool-request";
import { Badge, StatusBadge } from "@updatenight/ui/components/badge";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { TypeBadge } from "@updatenight/ui/components/type-badge";
import { PackagePlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { RequestToolDialog } from "@/src/components/request-tool-dialog";
import { ListingPromote } from "@/src/components/share/listing-promote";
import { TimeAgo } from "@/src/components/time-ago";
import { apiPost } from "@/src/lib/api";
import { placeName } from "@/src/lib/names";
import { sourceHost } from "@/src/lib/news";
import { isListingKind } from "@/src/lib/share/embed";
import { newAnswerIds, REQUEST_STATES, requestName } from "./request-state";
import { refreshRequestCount } from "./use-request-count";

function RequestRow({
	fresh,
	request,
}: {
	fresh: boolean;
	request: OwnToolRequest;
}) {
	const { entry, kind, rejectionReason, status, url } = request;
	const name = requestName(request);
	const { label, state } = REQUEST_STATES[status];
	const page = entry ? entryPagePath(entry) : null;
	return (
		<li className="rounded-3xl bg-frame p-4 sm:p-5">
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<h2 className="flex min-w-0 items-center gap-2 font-medium text-[17px] leading-6">
					<span className="min-w-0 break-words">{name}</span>
					{fresh && (
						<span className="shrink-0 rounded-full bg-foreground px-2 py-0.5 font-medium text-[11px] text-background leading-4">
							New
						</span>
					)}
				</h2>
				<StatusBadge state={state}>{label}</StatusBadge>
			</div>
			<div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-foreground/60 text-sm">
				<TypeBadge type={kind ?? "tool"} />
				{status === "pending" && request.priority && <Badge>Fast-track</Badge>}
				<a
					className="min-w-0 truncate rounded-sm underline-offset-3 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					href={url}
					rel="noopener noreferrer nofollow"
					target="_blank"
				>
					{sourceHost(url) ?? url}
				</a>
				<span>
					Sent <TimeAgo value={request.createdAt} />
				</span>
			</div>
			{status === "rejected" && rejectionReason && (
				<p className="mt-3 text-pretty break-words text-[15px] text-foreground/80 leading-relaxed">
					{rejectionReason}
				</p>
			)}
			{status === "approved" && entry && page && (
				<div className="mt-4 flex flex-col items-start gap-3">
					<Link className={buttonVariants({ size: "sm" })} href={page}>
						See its page
					</Link>
					{isListingKind(entry.kind) && (
						<ListingPromote
							className="w-full"
							kind={entry.kind}
							name={entry.name}
							slug={entry.slug}
						/>
					)}
				</div>
			)}
		</li>
	);
}

/** What the member asked to have added, and what became of each one. */
export function OwnRequests({ requests }: { requests: OwnToolRequest[] }) {
	const router = useRouter();
	// Kept from the first look: the marks stay while the page is open, also
	// after the server knows that the answers were seen.
	const [fresh] = useState(() => newAnswerIds(requests));

	useEffect(() => {
		if (fresh.length > 0) {
			apiPost("/api/tool-requests/mine/seen", { ids: fresh })
				.then(refreshRequestCount)
				.catch(() => undefined);
		}
	}, [fresh]);

	const ask = (
		<RequestToolDialog
			onSent={() => router.refresh()}
			triggerRender={<Button />}
		/>
	);
	const empty = requests.length === 0;
	return (
		<PageShell width="narrow">
			<PageHeader
				actions={empty ? undefined : ask}
				subtitle="The tools, MCP servers and skills you asked us to add."
				title={placeName("/account/requests")}
			/>
			{empty ? (
				<EmptyState
					action={ask}
					className="mt-8"
					description="Is something missing from the directory? Send its link, and the answer shows here."
					icon={<PackagePlus />}
					title="No requests yet"
				/>
			) : (
				<ul className="mt-8 flex flex-col gap-3">
					{requests.map((request) => (
						<RequestRow
							fresh={fresh.includes(request._id)}
							key={request._id}
							request={request}
						/>
					))}
				</ul>
			)}
		</PageShell>
	);
}
