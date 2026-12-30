"use client";

import { VerifiedBadge } from "@updatenight/ui/components/verified-badge";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, CircleAlert, Clock, Copy, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { useCopy } from "@/src/components/share/copy-link";
import { timeAgo } from "@/src/lib/time-ago";
import type { OrgDomain } from "./domain-api";

const METHOD_LABEL = {
	dns: "DNS record",
	meta: "meta tag",
	file: "file",
} as const;

/** The status pill of a domain. */
export function DomainStatus({ status }: { status: OrgDomain["status"] }) {
	if (status === "verified") {
		return <VerifiedBadge data-testid="domain-status" />;
	}
	if (status === "lapsed") {
		return (
			<span className={cn(TAG, "h-6")} data-testid="domain-status">
				<CircleAlert aria-hidden="true" className="size-3" />
				Proof missing
			</span>
		);
	}
	return (
		<span className={cn(TAG, "h-6")} data-testid="domain-status">
			<Clock aria-hidden="true" className="size-3" />
			Waiting for proof
		</span>
	);
}

/** One value to copy, as a labelled row: a record field, a tag, a file. */
function CopyRow({ label, value }: { label: string; value: string }) {
	const { copied, copy } = useCopy(value);
	return (
		<div className="flex min-w-0 items-center gap-3 rounded-xl bg-background py-1.5 pr-1.5 pl-3.5">
			<span className="w-14 shrink-0 text-[12.5px] text-foreground/60">
				{label}
			</span>
			<code className="min-w-0 flex-1 break-all font-mono text-[13px] text-foreground">
				{value}
			</code>
			<button
				aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
				className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-frame px-3 text-[13px] text-foreground transition-colors hover:bg-frame-hover"
				onClick={copy}
				type="button"
			>
				{copied ? (
					<Check aria-hidden="true" className="size-4" />
				) : (
					<Copy aria-hidden="true" className="size-4" />
				)}
				{copied ? "Copied" : "Copy"}
			</button>
		</div>
	);
}

/** "Checked 5m ago", kept fresh while the page stays open. */
function useCheckedLine(value: string | null): string | null {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);
	return value ? timeAgo(value, now) : null;
}

function statusLine(
	domain: OrgDomain,
	checked: string | null,
	dns: boolean
): string {
	const wait = dns ? " DNS changes can take a few minutes to show." : "";
	if (domain.status === "verified") {
		const how = domain.method ? ` by ${METHOD_LABEL[domain.method]}` : "";
		const when = checked ? ` Last checked ${checked}.` : "";
		const miss =
			domain.failCount > 0
				? " The last check missed it; one more miss removes the badge."
				: " We check it again every day.";
		return `Proved${how}.${when}${miss}`;
	}
	if (domain.status === "lapsed") {
		return "The proof was gone two checks in a row, so the badge was removed. Put it back, then check again.";
	}
	if (checked) {
		return `Not found yet (checked ${checked}).${wait}`;
	}
	return `Add ${dns ? "the record" : "the tag or the file"} below, then check.${wait}`;
}

/** The two ways to prove a domain on the website itself. */
function SiteProof({ domain }: { domain: OrgDomain }) {
	return (
		<>
			<p>Put this tag in the head of {domain.proof.homeUrls.join(" or ")}:</p>
			<CopyRow label="Tag" value={domain.proof.metaTag} />
			<p className="pt-1">Or serve a text file holding the value at:</p>
			<CopyRow label="File" value={domain.proof.fileUrl} />
			<CopyRow label="Value" value={domain.proof.value} />
		</>
	);
}

/** The DNS record first, the tag and the file one step further. */
function DnsProof({ domain }: { domain: OrgDomain }) {
	const [subdomain] = domain.proof.dnsNames.slice(1);
	return (
		<>
			<p className="text-[13.5px] text-foreground/70">
				Add a TXT record at your DNS provider. Keep it there: we check it every
				day.
			</p>
			<div className="space-y-2">
				<CopyRow label="Type" value="TXT" />
				<CopyRow label="Name" value={subdomain ?? domain.domain} />
				<CopyRow label="Value" value={domain.proof.value} />
			</div>
			{subdomain && (
				<p className="text-[12.5px] text-foreground/60">
					The record also counts on {domain.domain} itself (Name @).
				</p>
			)}
			{domain.proof.homeUrls.length > 0 && (
				<details className="rounded-xl bg-background/60 p-3">
					<summary className="cursor-pointer select-none text-[13.5px] text-foreground/70 hover:text-foreground">
						No DNS access? Use a meta tag or a file
					</summary>
					<div className="mt-3 space-y-2 text-[13.5px] text-foreground/70">
						<SiteProof domain={domain} />
					</div>
				</details>
			)}
		</>
	);
}

/**
 * One domain of a team or a person: its status, what to publish to prove it
 * and the buttons to check now or remove it. The setup steps stay open until
 * the domain is verified. On a shared host there is no DNS to edit (`dns`
 * false), so only the tag and the file show.
 */
export function DomainCard({
	domain,
	canManage,
	checking,
	dns = true,
	onCheck,
	onRemove,
}: {
	domain: OrgDomain;
	canManage: boolean;
	checking: boolean;
	dns?: boolean;
	onCheck: () => void;
	onRemove: () => void;
}) {
	const checked = useCheckedLine(domain.lastCheckedAt);
	const verified = domain.status === "verified";
	return (
		<li
			className="rounded-2xl bg-frame p-4 sm:p-5"
			data-domain={domain.domain}
			data-testid="domain-card"
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex min-w-0 flex-wrap items-center gap-2">
					<span className="break-all font-medium text-[16px] text-foreground">
						{domain.domain}
					</span>
					<DomainStatus status={domain.status} />
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<button
						className={verified ? PANEL_ACTION : PANEL_ACTION_SOLID}
						disabled={checking}
						onClick={onCheck}
						type="button"
					>
						<RefreshCw
							aria-hidden="true"
							className={cn("size-4", checking && "animate-spin")}
						/>
						{checking ? "Checking" : "Check now"}
					</button>
					{canManage && (
						<button className={PANEL_ACTION} onClick={onRemove} type="button">
							Remove
						</button>
					)}
				</div>
			</div>
			<p
				aria-live="polite"
				className="mt-2 text-[13.5px] text-foreground/60 leading-relaxed"
			>
				{statusLine(domain, checked, dns)}
			</p>
			<details className="group mt-4" open={!verified}>
				<summary className="cursor-pointer select-none text-[13.5px] text-foreground/70 hover:text-foreground">
					{verified ? "How it was proved" : "Set up"}
				</summary>
				<div className="mt-3 space-y-3">
					{dns ? (
						<DnsProof domain={domain} />
					) : (
						<div className="space-y-2 text-[13.5px] text-foreground/70">
							<SiteProof domain={domain} />
						</div>
					)}
				</div>
			</details>
		</li>
	);
}
