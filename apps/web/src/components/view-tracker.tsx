"use client";

import { useEffect } from "react";
import { ignoreFailedView } from "@/src/lib/ignore-failed-view";
import { trackPostSource } from "@/src/lib/insight-visit";
import { trackContentView, trackView } from "@/src/lib/track-view";

// Records a view when an entry is shown in the intercepted modal. Renders
// nothing: it exists only to fire the tracking effect on the client (not
// during prefetch), mirroring how the full page tracks via EntryDetailClient.
export function ViewTracker({ kind, slug }: { kind: string; slug: string }) {
	useEffect(() => {
		ignoreFailedView(trackView(kind, slug));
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
		ignoreFailedView(trackContentView(kind, id));
		if (kind === "post") {
			ignoreFailedView(trackPostSource(id));
		}
	}, [kind, id]);

	return null;
}
