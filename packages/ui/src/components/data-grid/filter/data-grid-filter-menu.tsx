"use client";

import { useDirection } from "@radix-ui/react-direction";
import type { ColumnFilter, Table } from "@tanstack/react-table";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	DataGridFilterItem,
	REMOVE_FILTER_SHORTCUTS,
} from "@updatenight/ui/components/data-grid/filter/data-grid-filter-item";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import {
	Sortable,
	SortableContent,
	SortableOverlay,
} from "@updatenight/ui/components/sortable";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import { getDefaultOperator } from "@updatenight/ui/lib/data-grid/filters";
import { cn } from "@updatenight/ui/lib/utils";
import { ListFilter } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

const FILTER_SHORTCUT_KEY = "f";

interface DataGridFilterMenuProps<TData>
	extends React.ComponentProps<typeof PopoverDrawerContent> {
	disabled?: boolean;
	table: Table<TData>;
}

export function DataGridFilterMenu<TData>({
	table,
	disabled,
	className,
	...props
}: DataGridFilterMenuProps<TData>) {
	const dir = useDirection();
	const id = React.useId();
	const labelId = React.useId();
	const descriptionId = React.useId();
	const [open, setOpen] = React.useState(false);
	const addButtonRef = React.useRef<HTMLButtonElement>(null);

	const columnFilters = table.getState().columnFilters;

	const { columnLabels, columns, columnVariants } = React.useMemo(() => {
		const labels = new Map<string, string>();
		const variants = new Map<string, string>();
		const filteringIds = new Set(columnFilters.map((f) => f.id));
		const availableColumns: { id: string; label: string }[] = [];

		for (const column of table.getAllColumns()) {
			if (!column.getCanFilter()) {
				continue;
			}

			const label = getDataGridColumnLabel(column);
			const variant = column.columnDef.meta?.cell?.variant ?? "short-text";

			labels.set(column.id, label);
			variants.set(column.id, variant);

			if (!filteringIds.has(column.id)) {
				availableColumns.push({ id: column.id, label });
			}
		}

		return {
			columnLabels: labels,
			columns: availableColumns,
			columnVariants: variants,
		};
	}, [columnFilters, table]);

	const onFilterAdd = React.useCallback(() => {
		const firstColumn = columns[0];
		if (!firstColumn) {
			return;
		}

		const variant = columnVariants.get(firstColumn.id) ?? "short-text";
		const defaultOperator = getDefaultOperator(variant);

		table.setColumnFilters((prevFilters) => [
			...prevFilters,
			{
				id: firstColumn.id,
				value: {
					operator: defaultOperator,
					value: "",
				},
			},
		]);
	}, [columns, columnVariants, table]);

	const onFilterUpdate = React.useCallback(
		(filterId: string, updates: Partial<ColumnFilter>) => {
			table.setColumnFilters((prevFilters) => {
				if (!prevFilters) {
					return prevFilters;
				}
				return prevFilters.map((filter) =>
					filter.id === filterId ? { ...filter, ...updates } : filter
				);
			});
		},
		[table]
	);

	const onFilterRemove = React.useCallback(
		(filterId: string) => {
			table.setColumnFilters((prevFilters) =>
				prevFilters.filter((item) => item.id !== filterId)
			);
		},
		[table]
	);

	const onFiltersReset = React.useCallback(() => {
		table.setColumnFilters(table.initialState.columnFilters ?? []);
	}, [table]);

	React.useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (
				event.target instanceof HTMLInputElement ||
				event.target instanceof HTMLTextAreaElement ||
				(event.target instanceof HTMLElement &&
					event.target.contentEditable === "true")
			) {
				return;
			}

			if (
				event.key.toLowerCase() === FILTER_SHORTCUT_KEY &&
				(event.ctrlKey || event.metaKey) &&
				event.shiftKey
			) {
				event.preventDefault();
				setOpen((prev) => !prev);
			}
		}

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const onTriggerKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLButtonElement>) => {
			if (
				REMOVE_FILTER_SHORTCUTS.has(event.key.toLowerCase()) &&
				columnFilters.length > 0
			) {
				event.preventDefault();
				onFiltersReset();
			}
		},
		[columnFilters.length, onFiltersReset]
	);

	return (
		<Sortable
			getItemValue={(item) => item.id}
			onValueChange={table.setColumnFilters}
			value={columnFilters}
		>
			<PopoverDrawer onOpenChange={setOpen} open={open}>
				<PopoverDrawerTrigger
					render={
						<Button
							className="font-normal"
							dir={dir}
							disabled={disabled}
							onKeyDown={onTriggerKeyDown}
							size="sm"
							variant="secondary"
						/>
					}
				>
					<ListFilter className="text-muted-foreground" />
					Filter
					{columnFilters.length > 0 && (
						<Badge
							className="h-[18.24px] rounded-[3.2px] px-[5.12px] font-mono font-normal text-[10.4px]"
							variant="secondary"
						>
							{columnFilters.length}
						</Badge>
					)}
				</PopoverDrawerTrigger>
				<PopoverDrawerContent
					align="start"
					aria-describedby={descriptionId}
					aria-labelledby={labelId}
					className={cn(
						"flex w-full max-w-(--radix-popover-content-available-width) flex-col gap-3.5 p-4 sm:min-w-[480px]",
						className
					)}
					dir={dir}
					{...props}
				>
					<div className="flex flex-col gap-1">
						<h4 className="font-medium leading-none" id={labelId}>
							{columnFilters.length > 0 ? "Filter by" : "No filters applied"}
						</h4>
						<p
							className={cn(
								"text-muted-foreground text-sm",
								columnFilters.length > 0 && "sr-only"
							)}
							id={descriptionId}
						>
							{columnFilters.length > 0
								? "Modify filters to narrow down your data."
								: "Add filters to narrow down your data."}
						</p>
					</div>
					{columnFilters.length > 0 && (
						<SortableContent
							className="flex max-h-[400px] flex-col gap-2 overflow-y-auto p-1"
							role="list"
						>
							{columnFilters.map((filter, index) => (
								<DataGridFilterItem
									columnLabels={columnLabels}
									columns={columns}
									columnVariants={columnVariants}
									dir={dir}
									filter={filter}
									filterItemId={`${id}-filter-${filter.id}`}
									index={index}
									key={filter.id}
									onFilterRemove={onFilterRemove}
									onFilterUpdate={onFilterUpdate}
									table={table}
								/>
							))}
						</SortableContent>
					)}
					<div className="flex w-full items-center gap-2">
						<Button
							className="rounded"
							disabled={columns.length === 0}
							onClick={onFilterAdd}
							ref={addButtonRef}
							size="sm"
						>
							Add filter
						</Button>
						{columnFilters.length > 0 && (
							<Button
								className="rounded"
								onClick={onFiltersReset}
								size="sm"
								variant="outline"
							>
								Reset filters
							</Button>
						)}
					</div>
				</PopoverDrawerContent>
			</PopoverDrawer>
			<SortableOverlay>
				<div className="flex items-center gap-2" dir={dir}>
					<div className="h-8 min-w-[72px] rounded-sm bg-primary/10" />
					<div className="h-8 w-32 rounded-sm bg-primary/10" />
					<div className="h-8 w-32 rounded-sm bg-primary/10" />
					<div className="h-8 w-36 rounded-sm bg-primary/10" />
					<div className="size-8 shrink-0 rounded-sm bg-primary/10" />
					<div className="size-8 shrink-0 rounded-sm bg-primary/10" />
				</div>
			</SortableOverlay>
		</Sortable>
	);
}
