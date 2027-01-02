import { BADGE_LINK } from "../lib/badge-classes";
import { Badge } from "./badge";

interface TagProps {
	className?: string;
	label: string;
	onClick?: () => void;
}

/** A tag: the word badge, as a button when it does something. */
export function Tag({ label, className, onClick }: TagProps) {
	if (onClick) {
		return (
			<Badge
				className={className}
				render={
					<button className={BADGE_LINK} onClick={onClick} type="button" />
				}
			>
				{label}
			</Badge>
		);
	}
	return <Badge className={className}>{label}</Badge>;
}
