import { IconPaperclip, IconPlus } from "@tabler/icons-react";
import { memo, type ReactNode } from "react";

export type AttachmentButtonIcon = "plus" | "paperclip";

export interface AttachmentButtonProps {
	/**
	 * Icon inside the button: "plus" (default), "paperclip", or any ReactNode
	 * rendered as is (size and color only apply to the built-in presets).
	 */
	icon?: AttachmentButtonIcon | ReactNode;
	onClick?: () => void;
}

function isIconName(value: unknown): value is AttachmentButtonIcon {
	return value === "plus" || value === "paperclip";
}

export const AttachmentButton = memo(function AttachmentButton({
	onClick,
	icon = "plus",
}: AttachmentButtonProps) {
	const iconClassName = "w-4 h-4 text-neutral-400 dark:text-neutral-600";
	let iconNode: ReactNode;
	if (isIconName(icon)) {
		iconNode =
			icon === "paperclip" ? (
				<IconPaperclip className={iconClassName} strokeWidth={2} />
			) : (
				<IconPlus className={iconClassName} strokeWidth={2} />
			);
	} else {
		iconNode = icon;
	}

	return (
		<button
			aria-label="Attach"
			className="flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted"
			onClick={onClick}
			type="button"
		>
			{iconNode}
		</button>
	);
});
