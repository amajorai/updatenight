"use client";

import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	addOrgToolAction,
	deleteOrgToolAction,
	fetchOrgToolsAction,
	submitOrgToolPubliclyAction,
} from "./org-tool-actions";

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
				"It is removed from your organization's private list. You can add the URL again later.",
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
		<div className="mt-12 border-foreground/10 border-t pt-8">
			{confirmDialog}
			<h2 className="mb-1 font-semibold text-foreground text-lg">
				Private Tools
			</h2>
			<p className="mb-6 text-foreground/50 text-sm">
				Tools only visible to your organization. Submit any of them publicly to
				add to the directory.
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
				<div className="space-y-2">
					{[1, 2, 3].map((i) => (
						<div
							className="h-14 animate-pulse rounded-md bg-foreground/5"
							key={i}
						/>
					))}
				</div>
			)}
			{!loading && tools.length === 0 && (
				<EmptyState
					className="py-6"
					description="Add a URL above."
					title="No private tools yet"
				/>
			)}
			{!loading && tools.length > 0 && (
				<div className="space-y-2">
					{tools.map((tool) => (
						<div
							className="flex items-center gap-3 rounded-md border border-foreground/8 p-3"
							key={tool._id}
						>
							{tool.ogImage && (
								<img
									alt=""
									aria-hidden="true"
									className="size-8 shrink-0 rounded object-cover"
									height={32}
									src={tool.ogImage}
									width={32}
								/>
							)}
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium text-foreground text-sm">
									{tool.name ?? tool.url}
								</p>
								{tool.tagline && (
									<p className="truncate text-foreground/50 text-xs">
										{tool.tagline}
									</p>
								)}
								<div className="mt-0.5 flex items-center gap-2">
									<a
										className="truncate text-foreground/30 text-xs hover:text-foreground/50"
										href={tool.url}
										rel="noopener noreferrer"
										target="_blank"
									>
										{tool.url}
									</a>
									{tool.ownedByOrg && (
										<span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-primary text-xs">
											Ours
										</span>
									)}
								</div>
							</div>
							<div className="flex shrink-0 items-center gap-2">
								{tool.submittedPublicly ? (
									<span className="text-foreground/40 text-xs">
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
		</div>
	);
}
