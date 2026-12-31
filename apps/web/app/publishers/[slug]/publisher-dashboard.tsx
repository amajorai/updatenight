"use client";

import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	EYEBROW,
	MEMBER_PANEL,
	MEMBER_PANEL_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import {
	addOrgToolAction,
	deleteOrgToolAction,
	fetchOrgToolsAction,
	submitOrgToolPubliclyAction,
} from "./org-tool-actions";

/** The shape of one private tool, for the skeleton. */
function ToolRowSample() {
	return (
		<div className="flex items-center gap-3 px-4 py-3">
			<div className="size-9 shrink-0 rounded-[10px] bg-frame" />
			<div className="min-w-0 flex-1">
				<p className="truncate font-medium text-[14px]">Name of the tool</p>
				<p className="truncate text-[13px]">What the tool does in one line</p>
				<p className="mt-0.5 truncate text-[12.5px]">Its web address</p>
			</div>
			<div className="h-8 w-28 shrink-0 rounded-full bg-frame" />
		</div>
	);
}

interface OrgToolRow {
	_id: string;
	createdAt: string;
	name?: string;
	ogImage?: string;
	ownedByOrg: boolean;
	status: string;
	submittedPublicly: boolean;
	tagline?: string;
	url: string;
}

interface PublisherDashboardProps {
	orgId: string;
}

export function PublisherDashboard({ orgId }: PublisherDashboardProps) {
	const [tools, setTools] = useState<OrgToolRow[]>([]);
	const [loading, setLoading] = useState(true);
	const [url, setUrl] = useState("");
	const [ownedByOrg, setOwnedByOrg] = useState(false);
	const [adding, setAdding] = useState(false);
	const { confirm, dialog: confirmDialog } = useConfirm();

	async function loadTools() {
		setLoading(true);
		try {
			const result = await fetchOrgToolsAction(orgId);
			setTools(result);
		} catch {
			toast.error("Failed to load tools.");
		} finally {
			setLoading(false);
		}
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: loadTools recreated each render; orgId prop change should re-fetch
	useEffect(() => {
		loadTools();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [orgId]);

	async function handleAdd(e: React.FormEvent) {
		e.preventDefault();
		if (!url.trim()) {
			return;
		}
		setAdding(true);
		try {
			const result = await addOrgToolAction(orgId, url.trim(), ownedByOrg);
			if (!result.ok) {
				toast.error(result.error ?? "Failed to add tool.");
				return;
			}
			setUrl("");
			toast.success("Tool added.");
			await loadTools();
		} finally {
			setAdding(false);
		}
	}

	async function handleDelete(tool: OrgToolRow) {
		const toolId = tool._id;
		const confirmed = await confirm({
			title: `Remove ${tool.name ?? tool.url}?`,
			description:
				"It is removed from your team's private list. You can add the URL again later.",
			actionLabel: "Remove tool",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		const result = await deleteOrgToolAction(orgId, toolId);
		if (!result.ok) {
			toast.error(result.error ?? "Failed to delete.");
			return;
		}
		setTools((prev) => prev.filter((t) => t._id !== toolId));
		toast.success("Tool removed.");
	}

	async function handleSubmitPublicly(tool: OrgToolRow) {
		const toolId = tool._id;
		const confirmed = await confirm({
			title: `Submit ${tool.name ?? tool.url} for public review?`,
			description:
				"An admin reviews it before it appears in the public catalog.",
			actionLabel: "Submit for review",
		});
		if (!confirmed) {
			return;
		}
		const result = await submitOrgToolPubliclyAction(orgId, toolId);
		if (!result.ok) {
			toast.error(result.error ?? "Failed to submit.");
			return;
		}
		setTools((prev) =>
			prev.map((t) =>
				t._id === toolId ? { ...t, submittedPublicly: true } : t
			)
		);
		toast.success("Submitted for public review.");
	}

	return (
		<section className={`${MEMBER_PANEL} mt-8 mb-6`}>
			{confirmDialog}
			<p className={EYEBROW}>Your publisher team</p>
			<h2 className={`${MEMBER_PANEL_TITLE} mt-2`}>Private tools</h2>
			<p className="mt-3 mb-6 max-w-xl text-[15px] text-foreground/60 leading-relaxed">
				Tools only visible to your team. Submit any of them publicly to add to
				the directory.
			</p>

			<form className="mb-6 flex items-end gap-2" onSubmit={handleAdd}>
				<div className="flex-1 space-y-1.5">
					<Label htmlFor="tool-url">Add a tool URL</Label>
					<Input
						disabled={adding}
						id="tool-url"
						onChange={(e) => setUrl(e.target.value)}
						placeholder="https://example.com"
						type="url"
						value={url}
					/>
				</div>
				<div className="flex items-center gap-2 pb-0.5">
					<div className="flex items-center gap-1.5">
						<Checkbox
							checked={ownedByOrg}
							id="tool-owned-by-org"
							onCheckedChange={(checked) => setOwnedByOrg(checked === true)}
						/>
						<Label
							className="font-normal text-muted-foreground"
							htmlFor="tool-owned-by-org"
						>
							We made this
						</Label>
					</div>
					<Button disabled={adding || !url.trim()} size="sm" type="submit">
						Add
					</Button>
				</div>
			</form>

			{loading && (
				<div className="overflow-hidden rounded-2xl bg-background">
					<ContentSkeleton label="Loading the private tools">
						<Repeat count={3}>
							{(index) => <ToolRowSample key={index} />}
						</Repeat>
					</ContentSkeleton>
				</div>
			)}
			{!loading && tools.length === 0 && (
				<EmptyState
					className="bg-background py-8"
					description="Add a URL above."
					title="No private tools yet"
				/>
			)}
			{!loading && tools.length > 0 && (
				<div className="divide-y divide-border overflow-hidden rounded-2xl bg-background">
					{tools.map((tool) => (
						<div className="flex items-center gap-3 px-4 py-3" key={tool._id}>
							{tool.ogImage && (
								<EntryLogoImage
									className="size-9 shrink-0 rounded-[10px] object-cover ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
									fallback={null}
									src={tool.ogImage}
								/>
							)}
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium text-[14px] text-foreground">
									{tool.name ?? tool.url}
								</p>
								{tool.tagline && (
									<p className="truncate text-[13px] text-foreground/60">
										{tool.tagline}
									</p>
								)}
								<div className="mt-0.5 flex items-center gap-2">
									<a
										className="truncate text-[12.5px] text-foreground/60 hover:text-foreground/70"
										href={tool.url}
										rel="noopener noreferrer"
										target="_blank"
									>
										{tool.url}
									</a>
									{tool.ownedByOrg && (
										<span className={`${TAG} h-6 shrink-0`}>Ours</span>
									)}
								</div>
							</div>
							<div className="flex shrink-0 items-center gap-2">
								{tool.submittedPublicly ? (
									<span className="text-[12.5px] text-foreground/60">
										Submitted for review
									</span>
								) : (
									<Button
										onClick={() => handleSubmitPublicly(tool)}
										size="sm"
										variant="outline"
									>
										Submit publicly
									</Button>
								)}
								<Button
									onClick={() => handleDelete(tool)}
									size="sm"
									variant="ghost"
								>
									Remove
								</Button>
							</div>
						</div>
					))}
				</div>
			)}
		</section>
	);
}
