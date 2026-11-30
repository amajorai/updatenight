"use client";

import { WORLDWIDE } from "@updatenight/types/deals";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
	countryName,
	DEFAULT_COUNTRY,
	type DealFilters,
	dealsHref,
	QUICK_COUNTRIES,
} from "@/src/lib/deals";
import { CountryFlag } from "./countries";

function chipLabel(code: string): string {
	return code === WORLDWIDE ? "Worldwide only" : countryName(code);
}

/**
 * Where the reader is. Singapore is the big first choice; the region's
 * other markets are one tap away and the rest sit under "More". Each choice
 * is a link to the same page with ?country=, so the choice stays in the URL
 * and the server renders the list. A new country starts at the first page.
 */
export function CountryPicker({
	filters,
	more,
	value,
}: {
	/** The page's filters; the country links keep campaign, kind and category. */
	filters: DealFilters;
	/** The "More" menu, in order (from moreCountries). Worldwide is added last. */
	more: readonly string[];
	/** The country shown now. */
	value: string;
}) {
	const [open, setOpen] = useState(false);
	const menu = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!open) {
			return;
		}
		const close = (event: MouseEvent) => {
			if (!menu.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setOpen(false);
			}
		};
		document.addEventListener("mousedown", close);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("mousedown", close);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	const href = (country: string) =>
		dealsHref({ ...filters, country, cursor: undefined });

	const chip = (code: string) => {
		const active = code === value;
		return (
			<Link
				aria-current={active ? "page" : undefined}
				className={cn(
					"inline-flex h-10 shrink-0 items-center gap-2 rounded-full pr-3.5 pl-3 text-[14px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
					active
						? "bg-foreground font-medium text-background"
						: "bg-foreground/[0.06] text-foreground/75 hover:bg-foreground/[0.1] hover:text-foreground"
				)}
				href={href(code)}
				key={code}
				scroll={false}
			>
				<CountryFlag code={code} size={18} />
				{chipLabel(code)}
			</Link>
		);
	};

	const sgActive = value === DEFAULT_COUNTRY;
	const menuCodes = [...more.filter((code) => code !== WORLDWIDE), WORLDWIDE];
	const moreActive = menuCodes.includes(value);

	return (
		<nav
			aria-label="Country"
			className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4"
		>
			<Link
				aria-current={sgActive ? "page" : undefined}
				className={cn(
					"group/sg flex shrink-0 items-center gap-3 rounded-2xl py-2.5 pr-5 pl-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
					sgActive
						? "bg-foreground text-background"
						: "bg-foreground/[0.06] text-foreground hover:bg-foreground/[0.1]"
				)}
				href={href(DEFAULT_COUNTRY)}
				scroll={false}
			>
				<CountryFlag className="ring-0" code={DEFAULT_COUNTRY} size={36} />
				<span className="flex flex-col">
					<span
						className={cn(
							"font-medium text-[11px] uppercase tracking-wider",
							sgActive ? "text-background/55" : "text-foreground/45"
						)}
					>
						Deals that work in
					</span>
					<span className="font-semibold text-[18px] leading-tight tracking-tight">
						{countryName(DEFAULT_COUNTRY)}
					</span>
				</span>
			</Link>

			<div className="flex min-w-0 items-center gap-2">
				{/* The quick picks scroll on a phone; "More" stays put so its menu is not clipped. */}
				<div className="-ml-4 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1 pl-4 [scrollbar-width:none] sm:ml-0 sm:pl-0">
					{QUICK_COUNTRIES.map(chip)}
				</div>
				<div className="relative shrink-0" ref={menu}>
					<button
						aria-expanded={open}
						aria-haspopup="true"
						className={cn(
							"inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
							moreActive
								? "bg-foreground font-medium text-background"
								: "bg-foreground/[0.06] text-foreground/75 hover:text-foreground"
						)}
						onClick={() => setOpen((current) => !current)}
						type="button"
					>
						{moreActive ? (
							<>
								<CountryFlag code={value} size={18} />
								{chipLabel(value)}
							</>
						) : (
							"More"
						)}
						<ChevronDown
							aria-hidden="true"
							className={cn(
								"size-4 transition-transform",
								open && "rotate-180"
							)}
						/>
					</button>
					{open && (
						<div className="absolute top-12 right-0 z-30 max-h-[60vh] w-60 overflow-y-auto rounded-2xl border bg-popover p-1.5 shadow-xl">
							{menuCodes.map((code) => (
								<Link
									aria-current={code === value ? "page" : undefined}
									className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[14px] text-foreground outline-none hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06]"
									href={href(code)}
									key={code}
									onClick={() => setOpen(false)}
									scroll={false}
								>
									<CountryFlag code={code} size={18} />
									<span className="flex-1">{chipLabel(code)}</span>
									{code === value && (
										<Check aria-hidden="true" className="size-4" />
									)}
								</Link>
							))}
						</div>
					)}
				</div>
			</div>
		</nav>
	);
}
