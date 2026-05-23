"use client";

import Link from "next/link";
import { useState } from "react";
import type { DiscoveryEntry, ViewMode } from "@/src/components/discovery";
import { DiscoveryRow, ViewModeToggle } from "@/src/components/discovery";
import { PreviewProvider } from "@/src/components/entry-preview-dialog";

interface Props {
	entries: DiscoveryEntry[];
	saveCount: number;
}

function ProfileLibraryContent({ entries, saveCount }: Props) {
	const [viewMode, setViewMode] = useState<ViewMode>(() => {
		if (typeof window === "undefined") {
			return "grid";
		}
		return (localStorage.getItem("profileViewMode") as ViewMode) ?? "grid";
	});

	const [centered, setCentered] = useState(() => {
		if (typeof window === "undefined") {
			return true;
		}
		const stored = localStorage.getItem("profileCentered");
		return stored === null ? true : stored === "true";
	});

	const handleViewMode = (m: ViewMode) => {
		setViewMode(m);
		localStorage.setItem("profileViewMode", m);
	};

	const handleCenteredToggle = () => {
		const next = !centered;
		setCentered(next);
		localStorage.setItem("profileCentered", String(next));
	};

	if (entries.length === 0) {
		return (
			<div className="py-16 text-center">
				<p className="mb-4 text-[15px] text-foreground/40">
					Nothing saved yet.
				</p>
				<Link
					className="rounded-full border border-border px-5 py-2 font-semibold text-foreground/70 text-sm transition-colors hover:bg-foreground/5"
					href="/tools"
				>
					Browse the catalog
				</Link>
			</div>
		);
	}

	return (
		<>
			<ViewModeToggle
				centered={centered}
				mode={viewMode}
				onCenteredToggle={handleCenteredToggle}
				onChange={handleViewMode}
			/>
			<div
				className={centered ? "mx-auto max-w-6xl px-4 sm:px-6" : "px-4 sm:px-6"}
			>
				<DiscoveryRow
					href="/library"
					items={entries}
					title="Recent Saves"
					viewMode={viewMode}
				/>
				{saveCount > 6 && (
					<div className="pb-4 text-center">
						<Link
							className="text-primary text-sm hover:underline"
							href="/library"
						>
							View all {saveCount} saved →
						</Link>
					</div>
				)}
			</div>
		</>
	);
}

export function ProfileLibrary({ entries, saveCount }: Props) {
	return (
		<PreviewProvider>
			<ProfileLibraryContent entries={entries} saveCount={saveCount} />
		</PreviewProvider>
	);
}
