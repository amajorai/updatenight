"use client";

import { useEffect } from "react";
import { trackContentView, trackView } from "@/src/lib/track-view";

// Records a view when an entry is shown in the intercepted modal. Renders
// nothing: it exists only to fire the tracking effect on the client (not
// during prefetch), mirroring how the full page tracks via EntryDetailClient.
export function ViewTracker({ kind, slug }: { kind: string; slug: string }) {
	useEffect(() => {
		trackView(kind, slug);
	}, [kind, slug]);

	return null;
}

// Records one open of a community post page or a news story page, the same
// way: on the client, once per open.
export function ContentViewTracker({
	id,
	kind,
}: {
	id: string;
	kind: "post" | "news";
}) {
	useEffect(() => {
		trackContentView(kind, id);
	}, [kind, id]);

	return null;
}
