"use client";

import { Button } from "@updatenight/ui/components/button";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ignoreFailedView } from "@/src/lib/ignore-failed-view";
import { whenPersonHere } from "@/src/lib/person-signal";
import { trackView } from "@/src/lib/track-view";

interface EntryDetailClientProps {
	/** Pages with a breadcrumb only need the view tracking. */
	hideBack?: boolean;
	kind: string;
	slug: string;
}

export function EntryDetailClient({
	hideBack = false,
	kind,
	slug,
}: EntryDetailClientProps) {
	const router = useRouter();

	useEffect(
		() =>
			whenPersonHere(() => {
				ignoreFailedView(trackView(kind, slug));
			}),
		[kind, slug]
	);

	if (hideBack) {
		return null;
	}

	return (
		<Button
			className="mb-6 gap-1 px-0 text-foreground/60 hover:bg-transparent hover:text-foreground"
			onClick={() => router.back()}
			variant="ghost"
		>
			<ChevronLeft className="size-4" />
			Back
		</Button>
	);
}
