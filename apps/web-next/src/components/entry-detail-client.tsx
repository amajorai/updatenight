"use client";

import { IconChevronLeft } from "@tabler/icons-react";
import { Button } from "@updatenight/ui/components/button";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

interface EntryDetailClientProps {
	entryId: string;
}

export function EntryDetailClient({ entryId }: EntryDetailClientProps) {
	const router = useRouter();

	useEffect(() => {
		fetch("/api/track-view", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ entryId }),
		}).catch(() => {
			// fire-and-forget — silently ignore view tracking failures
		});
	}, [entryId]);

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
