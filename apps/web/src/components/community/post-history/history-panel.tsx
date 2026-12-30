"use client";

import type {
	HiddenVersionReason,
	PostHistory,
	StaffPostHistory,
	StaffPostVersion,
} from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import Loader from "@updatenight/ui/components/loader";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useViewer } from "@/src/lib/use-viewer";
import {
	type LoadedHistory,
	loadPostHistory,
	staffActions,
} from "./history-data";
import { HistoryVersion } from "./history-version";

const NOTE = "text-[14px] text-foreground/60 leading-relaxed";

const HIDDEN_NOTES: Record<HiddenVersionReason, string> = {
	moderated: "Only moderators see it, because a moderator changed the text.",
	quick: "Only moderators see it: a quick fix right after posting.",
	removed: "Only moderators see it: a moderator removed it.",
};

const STATE_NOTES: Record<StaffPostHistory["state"], string | null> = {
	deleted: "This was deleted. Only moderators can see its history.",
	hidden: "This is hidden. Only moderators can see its history.",
	published: null,
};

/** What a version is called, by its place in the list. */
function nameOf(index: number, count: number, deleted: boolean): string {
	if (index === 0) {
		return deleted ? "Last version" : "Current version";
	}
	return index === count - 1 ? "First version" : "Earlier version";
}

/** What moderators see under a version, and the button to take it out. */
function StaffVersion({
	busy,
	onRemoved,
	version,
}: {
	busy: boolean;
	onRemoved: (removed: boolean) => void;
	version: StaffPostVersion;
}) {
	const { current, hiddenFromPublic } = version;
	const removed = hiddenFromPublic === "removed";
	const canChange = !current && (removed || !hiddenFromPublic);
	if (!(hiddenFromPublic || canChange)) {
		return null;
	}
	return (
		<div className="flex flex-wrap items-center gap-2 text-[13px] text-foreground/60">
			{hiddenFromPublic && (
				<span className="mr-auto">{HIDDEN_NOTES[hiddenFromPublic]}</span>
			)}
			{canChange && (
				<Button
					disabled={busy}
					onClick={() => onRemoved(!removed)}
					size="sm"
					type="button"
					variant="outline"
				>
					{removed ? "Show again" : "Remove version"}
				</Button>
			)}
		</div>
	);
}

function Versions({
	busy,
	history,
	onRemoved,
	state = "published",
}: {
	busy: boolean;
	history: PostHistory | StaffPostHistory;
	onRemoved: (version: number, removed: boolean) => void;
	state?: StaffPostHistory["state"];
}) {
	const { dropped, versions } = history;
	const note = STATE_NOTES[state];
	return (
		<>
			{note && <p className={NOTE}>{note}</p>}
			{versions.length === 1 && state !== "deleted" && (
				<p className={NOTE}>There are no earlier versions.</p>
			)}
			<ol className="flex flex-col gap-3">
				{versions.map((version, index) => (
					<HistoryVersion
						before={versions[index + 1]}
						key={version.version}
						name={nameOf(index, versions.length, state === "deleted")}
						version={version}
					>
						{"editor" in version && (
							<StaffVersion
								busy={busy}
								onRemoved={(removed) => onRemoved(version.version, removed)}
								version={version}
							/>
						)}
					</HistoryVersion>
				))}
			</ol>
			{dropped && (
				<p className={NOTE}>
					Some versions in between are not kept, because there were too many.
				</p>
			)}
		</>
	);
}

function LoadedPanel({ postId, staff }: { postId: string; staff: boolean }) {
	const [loaded, setLoaded] = useState<LoadedHistory | null | undefined>();
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		setFailed(false);
		try {
			setLoaded(await loadPostHistory(postId, staff));
		} catch {
			setFailed(true);
		}
	}, [postId, staff]);

	useEffect(() => {
		load();
	}, [load]);

	async function setRemoved(version: number, removed: boolean) {
		setBusy(true);
		try {
			const answer = await staffActions.setVersionRemovedAction(
				postId,
				version,
				removed
			);
			if (!answer.ok) {
				throw new Error(answer.error);
			}
			await load();
			toast.success(removed ? "Version removed" : "Version shown again");
		} catch (error) {
			toast.error(
				(error instanceof Error && error.message) ||
					"Could not change the history."
			);
		} finally {
			setBusy(false);
		}
	}

	if (failed) {
		return (
			<div className="flex flex-col items-start gap-3">
				<p className={NOTE}>The history could not load.</p>
				<Button onClick={load} type="button" variant="outline">
					Try again
				</Button>
			</div>
		);
	}
	if (loaded === undefined) {
		return <Loader />;
	}
	if (!loaded) {
		return <p className={NOTE}>There is no history to show here.</p>;
	}
	return (
		<Versions
			busy={busy}
			history={loaded.history}
			onRemoved={setRemoved}
			state={loaded.staff ? loaded.history.state : undefined}
		/>
	);
}

/** The versions of one post or reply, as the viewer may see them. */
export function HistoryPanel({
	postId,
	signedInHint,
}: {
	postId: string;
	signedInHint: boolean;
}) {
	const { signedIn, viewer } = useViewer(signedInHint);
	// Whether it is a moderator decides which history to ask for.
	if (signedIn && !viewer) {
		return <Loader />;
	}
	return (
		<LoadedPanel
			key={postId}
			postId={postId}
			staff={viewer?.role === "admin"}
		/>
	);
}
