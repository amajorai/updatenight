"use client";

import { type FormEvent, useState } from "react";
import { cn } from "../lib/utils";
import { Button } from "./button";
import { Input } from "./input";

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
			<Input
				className="rounded-md bg-foreground/8 pr-24"
				inputSize="lg"
				onChange={(e) => setQuery(e.target.value)}
				placeholder={placeholder}
				type="search"
				value={query}
			/>
			<Button
				className="absolute right-1.5 rounded-sm"
				disabled={loading || !query.trim()}
				size="sm"
				type="submit"
				variant="default"
			>
				{loading ? "..." : getSearchLabel(query)}
			</Button>
		</form>
	);
}
