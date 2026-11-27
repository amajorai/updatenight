"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { useEffect, useState } from "react";
import { sileo } from "sileo";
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

	async function loadTools() {
		setLoading(true);
		try {
			const result = await fetchOrgToolsAction(orgId);
			setTools(result);
		} catch {
			sileo.error({ title: "Failed to load tools." });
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
				sileo.error({ title: result.error ?? "Failed to add tool." });
				return;
			}
			setUrl("");
			sileo.success({ title: "Tool added." });
			await loadTools();
		} finally {
			setAdding(false);
		}
	}

	async function handleDelete(toolId: string) {
		// biome-ignore lint/suspicious/noAlert: inline confirmation for destructive action
		if (!window.confirm("Remove this tool from your private list?")) {
			return;
		}
		const result = await deleteOrgToolAction(orgId, toolId);
		if (!result.ok) {
			sileo.error({ title: result.error ?? "Failed to delete." });
			return;
		}
		setTools((prev) => prev.filter((t) => t._id !== toolId));
		sileo.success({ title: "Tool removed." });
	}

	async function handleSubmitPublicly(toolId: string) {
		if (
			// biome-ignore lint/suspicious/noAlert: inline confirmation for submit action
			!window.confirm(
				"Submit this tool for public review? It'll appear in the admin requests queue."
			)
		) {
			return;
		}
		const result = await submitOrgToolPubliclyAction(orgId, toolId);
		if (!result.ok) {
			sileo.error({ title: result.error ?? "Failed to submit." });
			return;
		}
		setTools((prev) =>
			prev.map((t) =>
				t._id === toolId ? { ...t, submittedPublicly: true } : t
			)
		);
		sileo.success({ title: "Submitted for public review." });
	}

	return (
		<div className="mt-12 border-foreground/10 border-t pt-8">
			<h2 className="mb-1 font-semibold text-foreground text-lg">
				Private Tools
			</h2>
			<p className="mb-6 text-foreground/50 text-sm">
				Tools only visible to your organization. Submit any of them publicly to
				add to the directory.
			</p>

			<form className="mb-6 flex items-end gap-2" onSubmit={handleAdd}>
				<div className="flex-1 space-y-1.5">
					<label
						className="font-medium text-foreground text-sm"
						htmlFor="tool-url"
					>
						Add a tool URL
					</label>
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
					<label className="flex items-center gap-1.5 text-foreground/60 text-sm">
						<input
							checked={ownedByOrg}
							className="rounded"
							onChange={(e) => setOwnedByOrg(e.target.checked)}
							type="checkbox"
						/>
						We made this
					</label>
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
										onClick={() => handleSubmitPublicly(tool._id)}
										size="sm"
										variant="outline"
									>
										Submit publicly
									</Button>
								)}
								<Button
									onClick={() => handleDelete(tool._id)}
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
