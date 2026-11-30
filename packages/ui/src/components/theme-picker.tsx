"use client";

import { Button } from "@updatenight/ui/components/button";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

const themeOptions = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	{ value: "system", label: "System", icon: Monitor },
] as const;

/** Light, dark and system buttons for the user menu. */
export function ThemePicker() {
	const { theme, setTheme } = useTheme();

	return (
		<div className="px-2 py-1.5">
			<p className="mb-2 text-muted-foreground text-xs">Theme</p>
			<div className="grid grid-cols-3 gap-1">
				{themeOptions.map(({ value, label, icon: Icon }) => (
					<Button
						className={`flex h-auto w-full flex-col items-center gap-1 rounded-lg py-1.5 text-xs ${
							theme === value
								? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
								: "text-muted-foreground hover:bg-foreground/5"
						}`}
						key={value}
						onClick={() => setTheme(value)}
						variant="ghost"
					>
						<Icon className="h-3.5 w-3.5" />
						{label}
					</Button>
				))}
			</div>
		</div>
	);
}
