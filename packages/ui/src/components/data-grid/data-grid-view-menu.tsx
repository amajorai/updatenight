"use client";

import { useDirection } from "@radix-ui/react-direction";
import type { Table } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@updatenight/ui/components/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@updatenight/ui/components/popover";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Settings2 } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

interface DataGridViewMenuProps<TData>
	extends React.ComponentProps<typeof PopoverContent> {
	disabled?: boolean;
	table: Table<TData>;
}

export function DataGridViewMenu<TData>({
	table,
	disabled,
	className,
	...props
}: DataGridViewMenuProps<TData>) {
	const dir = useDirection();

	const columns = React.useMemo(
		() =>
			table
				.getAllColumns()
				.filter(
					(column) =>
						typeof column.accessorFn !== "undefined" && column.getCanHide()
				),
		[table]
	);

	return (
		<Popover>
			<PopoverTrigger
				render={
					<Button
						aria-label="Toggle columns"
						className="ms-auto hidden h-8 font-normal lg:flex"
						dir={dir}
						disabled={disabled}
						role="combobox"
						size="sm"
						variant="secondary"
					/>
				}
			>
				<Settings2 className="text-muted-foreground" />
				View
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className={cn("w-44 p-0", className)}
				dir={dir}
				{...props}
			>
				<Command>
					<CommandInput placeholder="Search columns..." />
					<CommandList>
						<CommandEmpty>No columns found.</CommandEmpty>
						<CommandGroup>
							{columns.map((column) => (
								<CommandItem
									key={column.id}
									onSelect={() =>
										column.toggleVisibility(!column.getIsVisible())
									}
								>
									<span className="truncate">
										{getDataGridColumnLabel(column)}
									</span>
									<Check
										className={cn(
											"ms-auto size-4 shrink-0",
											column.getIsVisible() ? "opacity-100" : "opacity-0"
										)}
									/>
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
