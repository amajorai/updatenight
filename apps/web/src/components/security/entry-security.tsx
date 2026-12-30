import type { AdvisoryEntryKind } from "@updatenight/types/security-advisories";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronRight, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { PANEL_HOVER } from "@/src/components/gallery/gallery-classes";
import { loadEntrySecurity } from "@/src/lib/security-data";

/**
 * One line on the page of an entry with known security problems, which opens
 * them on the security page. Nothing when none are known.
 */
export async function EntrySecurity({
	className,
	kind,
	slug,
}: {
	className?: string;
	kind: AdvisoryEntryKind;
	slug: string;
}) {
	const known = await loadEntrySecurity(kind, slug);
	if (!known) {
		return null;
	}
	return (
		<Link
			className={cn(
				PANEL_HOVER,
				"flex items-center gap-3 px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
				className
			)}
			data-testid="entry-security"
			href={known.href}
		>
			<ShieldAlert
				aria-hidden="true"
				className="size-5 shrink-0 text-foreground/50"
			/>
			<span className="min-w-0 flex-1">
				<span className="block font-medium text-[14px] text-foreground leading-5">
					{known.title}
				</span>
				<span className="block break-words text-[13.5px] text-foreground/60 leading-5">
					{known.detail}
				</span>
			</span>
			<ChevronRight
				aria-hidden="true"
				className="size-4 shrink-0 text-foreground/40"
			/>
		</Link>
	);
}
