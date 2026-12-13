"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

const themeOptions = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	{ value: "system", label: "System", icon: Monitor },
] as const;

/**
 * Light, dark and system choices for the user menu.
 *
 * They are radio items of the menu, not plain buttons. A plain button inside
 * a menu takes the focus when the menu opens with the mouse, and the browser
 * then scrolls a tall menu down to it, away from its first rows. As menu
 * items the arrow keys reach them too, and choosing one leaves the menu open.
 */
export function ThemePicker() {
	const { theme, setTheme } = useTheme();

	return (
		<div className="px-2 py-1.5">
			<p className="mb-2 text-muted-foreground text-xs">Theme</p>
			<MenuPrimitive.RadioGroup
				aria-label="Theme"
				className="grid grid-cols-3 gap-1"
				onValueChange={(value: string) => setTheme(value)}
				value={theme}
			>
				{themeOptions.map(({ value, label, icon: Icon }) => (
					<MenuPrimitive.RadioItem
						className="flex cursor-pointer select-none flex-col items-center gap-1 rounded-lg px-3 py-2 font-medium text-muted-foreground text-xs outline-hidden transition-colors data-checked:data-highlighted:bg-foreground/15 data-checked:bg-foreground/10 data-highlighted:bg-foreground/5 data-checked:text-foreground data-highlighted:text-foreground"
						data-slot="theme-option"
						key={value}
						value={value}
					>
						<Icon className="h-3.5 w-3.5 shrink-0" />
						{label}
					</MenuPrimitive.RadioItem>
				))}
			</MenuPrimitive.RadioGroup>
		</div>
	);
}
