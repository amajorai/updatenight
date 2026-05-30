"use client";

import { IconChevronLeft } from "@tabler/icons-react";
import { Button } from "@updatenight/ui/components/button";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { trackView } from "@/src/lib/track-view";

interface EntryDetailClientProps {
	kind: string;
	slug: string;
}

export function EntryDetailClient({ kind, slug }: EntryDetailClientProps) {
	const router = useRouter();

	useEffect(() => {
		trackView(kind, slug);
	}, [kind, slug]);

	return (
		<Button
			className="mb-6 gap-1 px-0 text-foreground/50 hover:bg-transparent hover:text-foreground"
			onClick={() => router.back()}
			variant="ghost"
		>
			<IconChevronLeft className="size-4" />
			Back
		</Button>
	);
}
