import { EmptyState as BaseEmptyState } from "@updatenight/ui/components/empty";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";

export function EmptyState({
	actionHref,
	actionLabel,
	description,
	icon: Icon,
	title,
}: {
	actionHref: string;
	actionLabel: string;
	description: string;
	icon: LucideIcon;
	title: string;
}) {
	return (
		<BaseEmptyState
			action={
				<Link className={PRIMARY_ACTION} href={actionHref}>
					{actionLabel}
				</Link>
			}
			className="border-0 bg-frame"
			description={description}
			icon={<Icon aria-hidden="true" className="size-5" />}
			title={title}
		/>
	);
}
