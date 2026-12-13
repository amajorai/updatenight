"use client";

import type { ColumnFilter, Table } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@updatenight/ui/components/command";
import { DataGridFilterInput } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-input";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@updatenight/ui/components/select";
import {
	SortableItem,
	SortableItemHandle,
} from "@updatenight/ui/components/sortable";
import {
	getDefaultOperator,
	getOperatorsForVariant,
} from "@updatenight/ui/lib/data-grid/filters";
import type {
	FilterOperator,
	FilterValue,
} from "@updatenight/ui/lib/data-grid/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, ChevronsUpDown, GripVertical, Trash2 } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export const REMOVE_FILTER_SHORTCUTS = new Set(["backspace", "delete"]);
const OPERATORS_WITHOUT_VALUE = new Set([
	"isEmpty",
	"isNotEmpty",
	"isTrue",
	"isFalse",
]);

interface DataGridFilterItemProps<TData> {
	columnLabels: Map<string, string>;
	columns: { id: string; label: string }[];
	columnVariants: Map<string, string>;
	dir: "ltr" | "rtl";
	filter: ColumnFilter;
	filterItemId: string;
	index: number;
	onFilterRemove: (filterId: string) => void;
	onFilterUpdate: (filterId: string, updates: Partial<ColumnFilter>) => void;
	table: Table<TData>;
}

export function DataGridFilterItem<TData>({
	filter,
	index,
	filterItemId,
	dir,
	columns,
	columnLabels,
	columnVariants,
	table,
	onFilterUpdate,
	onFilterRemove,
}: DataGridFilterItemProps<TData>) {
	const fieldListboxId = `${filterItemId}-field-listbox`;
	const fieldTriggerId = `${filterItemId}-field-trigger`;
	const operatorListboxId = `${filterItemId}-operator-listbox`;
	const inputId = `${filterItemId}-input`;

	const [showFieldSelector, setShowFieldSelector] = React.useState(false);
	const [showOperatorSelector, setShowOperatorSelector] = React.useState(false);

	const variant = columnVariants.get(filter.id) ?? "short-text";
	const filterValue = filter.value as FilterValue | undefined;
	const operator = filterValue?.operator ?? getDefaultOperator(variant);

	const operators = getOperatorsForVariant(variant);
	const needsValue = !OPERATORS_WITHOUT_VALUE.has(operator);

	const column = table.getColumn(filter.id);

	const onItemKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (
				event.target instanceof HTMLInputElement ||
				event.target instanceof HTMLTextAreaElement
			) {
				return;
			}

			if (showFieldSelector || showOperatorSelector) {
				return;
			}

			if (REMOVE_FILTER_SHORTCUTS.has(event.key.toLowerCase())) {
				event.preventDefault();
				onFilterRemove(filter.id);
			}
		},
		[filter.id, showFieldSelector, showOperatorSelector, onFilterRemove]
	);

	const onOperatorChange = React.useCallback(
		(newOperator: FilterOperator | null) => {
			if (newOperator === null) {
				return;
			}
			onFilterUpdate(filter.id, {
				value: {
					operator: newOperator,
					value: filterValue?.value,
					endValue: filterValue?.endValue,
				},
			});
		},
		[filter.id, filterValue?.value, filterValue?.endValue, onFilterUpdate]
	);

	const onValueChange = React.useCallback(
		(newValue: string | number | string[] | undefined) => {
			onFilterUpdate(filter.id, {
				value: {
					operator,
					value: newValue,
					endValue: filterValue?.endValue,
				},
			});
		},
		[filter.id, operator, filterValue?.endValue, onFilterUpdate]
	);

	const onEndValueChange = React.useCallback(
		(newValue: string | number | string[] | undefined) => {
			onFilterUpdate(filter.id, {
				value: {
					operator,
					value: filterValue?.value,
					endValue: newValue as string | number | undefined,
				},
			});
		},
		[filter.id, operator, filterValue?.value, onFilterUpdate]
	);

	return (
		<SortableItem
			className="flex items-center gap-2"
			id={filterItemId}
			onKeyDown={onItemKeyDown}
			role="listitem"
			tabIndex={-1}
			value={filter.id}
		>
			<div className="min-w-[72px] text-center">
				{index === 0 ? (
					<span className="text-muted-foreground text-sm">Where</span>
				) : (
					<span className="text-muted-foreground text-sm">And</span>
				)}
			</div>
			<PopoverDrawer
				onOpenChange={setShowFieldSelector}
				open={showFieldSelector}
			>
				<PopoverDrawerTrigger
					render={
						<Button
							aria-controls={fieldListboxId}
							className="w-32 justify-between rounded font-normal"
							dir={dir}
							id={fieldTriggerId}
							size="sm"
							variant="outline"
						/>
					}
				>
					<span className="truncate">{columnLabels.get(filter.id)}</span>
					<ChevronsUpDown className="opacity-50" />
				</PopoverDrawerTrigger>
				<PopoverDrawerContent
					align="start"
					className="w-40 p-0"
					dir={dir}
					id={fieldListboxId}
				>
					<Command>
						<CommandInput placeholder="Search fields..." />
						<CommandList>
							<CommandEmpty>No fields found.</CommandEmpty>
							<CommandGroup>
								{columns.map((column) => (
									<CommandItem
										key={column.id}
										onSelect={(value) => {
											const newVariant =
												columnVariants.get(value) ?? "short-text";
											const newOperator = getDefaultOperator(newVariant);

											table.setColumnFilters((prevFilters) =>
												prevFilters.map((f) =>
													f.id === filter.id
														? {
																id: value,
																value: {
																	operator: newOperator,
																	value: "",
																},
															}
														: f
												)
											);
											setShowFieldSelector(false);
										}}
										value={column.id}
									>
										<span className="truncate">{column.label}</span>
										<Check
											className={cn(
												"ms-auto",
												column.id === filter.id ? "opacity-100" : "opacity-0"
											)}
										/>
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverDrawerContent>
			</PopoverDrawer>
			<Select
				onOpenChange={setShowOperatorSelector}
				onValueChange={onOperatorChange}
				open={showOperatorSelector}
				value={operator}
			>
				<SelectTrigger
					aria-controls={operatorListboxId}
					className="w-32 rounded lowercase"
					size="sm"
				>
					<div className="truncate">
						<SelectValue />
					</div>
				</SelectTrigger>
				<SelectContent id={operatorListboxId}>
					{operators.map((op) => (
						<SelectItem className="lowercase" key={op.value} value={op.value}>
							{op.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<div className="min-w-36 max-w-60 flex-1">
				{needsValue && column ? (
					<DataGridFilterInput
						column={column}
						dir={dir}
						endValue={filterValue?.endValue}
						inputId={inputId}
						key={filter.id}
						onEndValueChange={onEndValueChange}
						onValueChange={onValueChange}
						operator={operator}
						value={filterValue?.value}
						variant={variant}
					/>
				) : (
					<div
						aria-label={`${columnLabels.get(filter.id)} filter is empty`}
						aria-live="polite"
						className="h-8 w-full rounded border bg-transparent dark:bg-input/30"
						id={inputId}
						role="status"
					/>
				)}
			</div>
			<Button
				aria-controls={filterItemId}
				className="size-8 rounded"
				onClick={() => onFilterRemove(filter.id)}
				size="icon"
				variant="outline"
			>
				<Trash2 />
			</Button>
			<SortableItemHandle asChild>
				<Button className="size-8 rounded" size="icon" variant="outline">
					<GripVertical />
				</Button>
			</SortableItemHandle>
		</SortableItem>
	);
}
