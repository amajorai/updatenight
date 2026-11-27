import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState as BaseEmptyState } from "@updatenight/ui/components/empty";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";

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
				<Link
					className={buttonVariants({ size: "sm", className: "rounded-full" })}
					href={actionHref}
				>
					{actionLabel}
				</Link>
			}
			className="border-dashed"
			description={description}
			icon={<Icon aria-hidden="true" className="size-5" />}
			title={title}
		/>
	);
}
