"use client";

import { IconX } from "@tabler/icons-react";
import { Button } from "@updatenight/ui/components/button";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function InterceptedModal({ children }: { children: React.ReactNode }) {
	const router = useRouter();

	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				router.back();
			}
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [router]);

	return (
		<div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-dismiss */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: backdrop click-to-dismiss */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-dismiss */}
			<div
				className="absolute inset-0 bg-black/50 backdrop-blur-sm"
				onClick={() => router.back()}
			/>
			<div className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl bg-background shadow-2xl sm:rounded-2xl">
				<div className="sticky top-0 z-10 flex items-center justify-end border-foreground/[0.06] border-b bg-background px-4 py-3">
					<Button
						aria-label="Close"
						className="text-foreground/50 hover:text-foreground"
						onClick={() => router.back()}
						size="icon-sm"
						variant="ghost"
					>
						<IconX className="size-4" />
					</Button>
				</div>
				{children}
			</div>
		</div>
	);
}
