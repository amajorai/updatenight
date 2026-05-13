import { type FormEvent, useState } from "react";
import { cn } from "../lib/utils";

interface SearchBoxProps {
	className?: string;
	loading?: boolean;
	onSearch: (query: string, mode: "search" | "ask") => void;
	placeholder?: string;
}

export function SearchBox({
	onSearch,
	placeholder = "Search tools, skills, MCP servers...",
	className,
	loading,
}: SearchBoxProps) {
	const [query, setQuery] = useState("");

	function getSearchLabel(q: string) {
		return q.trim().endsWith("?") ? "Ask" : "Search";
	}

	function handleSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!query.trim()) {
			return;
		}
		const mode = query.trim().endsWith("?") ? "ask" : "search";
		onSearch(query.trim(), mode);
	}

	return (
		<form
			className={cn("relative flex items-center", className)}
			onSubmit={handleSubmit}
		>
			<input
				className="w-full rounded-md bg-foreground/8 px-4 py-2.5 text-foreground text-sm transition-all placeholder:text-foreground/40 focus:outline-none focus:ring-1 focus:ring-[#F5C518]/60"
				onChange={(e) => setQuery(e.target.value)}
				placeholder={placeholder}
				type="search"
				value={query}
			/>
			<button
				className="absolute right-2 rounded bg-[#F5C518] px-3 py-1 font-medium text-black text-xs transition-opacity disabled:opacity-40"
				disabled={loading || !query.trim()}
				type="submit"
			>
				{loading ? "..." : getSearchLabel(query)}
			</button>
		</form>
	);
}
