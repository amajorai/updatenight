import type { ElementType } from "react";

/**
 * A tab's icon in the phone bars of the site and the admin, as the titan.tf
 * phone bar draws it: 24px, stroke 1.8, and 2.4 on the current page. The
 * colour comes from the tab: the ink at 75%, full on the current page.
 */
export function TabIcon({
	active,
	icon: Icon,
}: {
	active: boolean;
	icon: ElementType;
}) {
	return (
		<Icon
			aria-hidden="true"
			className="size-6"
			strokeWidth={active ? 2.4 : 1.8}
		/>
	);
}
