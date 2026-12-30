"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Search } from "lucide-react";
import { useState } from "react";

/**
 * The search of an admin list. It asks the server when Enter or the search
 * button is pressed, so it also finds rows the loaded list does not hold. An
 * empty search shows the whole list again.
 */
export function AdminSearch({
	label,
	loading,
	onSearch,
	placeholder,
}: {
	/** What the search button does, for screen readers. */
	label: string;
	loading: boolean;
	onSearch: (search: string) => void;
	placeholder: string;
}) {
	const [search, setSearch] = useState("");
	return (
		<div className="flex w-full gap-2 sm:w-auto">
			<Input
				className="w-full sm:w-64"
				onChange={(e) => setSearch(e.target.value)}
				onKeyDown={(e) => {
					if (
						e.key === "Enter" &&
						!(e.nativeEvent.isComposing || e.keyCode === 229)
					) {
						onSearch(search);
					}
				}}
				placeholder={placeholder}
				value={search}
			/>
			<Button
				aria-label={label}
				disabled={loading}
				onClick={() => onSearch(search)}
				size="sm"
				variant="secondary"
			>
				<Search className="size-4" />
			</Button>
		</div>
	);
}
