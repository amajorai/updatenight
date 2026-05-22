"use client";

import { useDirection } from "@radix-ui/react-direction";
import type { ColumnSort, SortDirection, Table } from "@tanstack/react-table";
import { Badge } from "@updatenight/ui/components/badge";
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@updatenight/ui/components/select";
import {
	Sortable,
	SortableContent,
	SortableItem,
	SortableItemHandle,
	SortableOverlay,
} from "@updatenight/ui/components/sortable";
import { cn } from "@updatenight/ui/lib/utils";
import {
	ArrowDownUp,
	ChevronsUpDown,
	GripVertical,
	Trash2,
} from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

const SORT_SHORTCUT_KEY = "s";
const REMOVE_SORT_SHORTCUTS = new Set(["backspace", "delete"]);

const SORT_ORDERS = [
	{ label: "Asc", value: "asc" },
	{ label: "Desc", value: "desc" },
];

interface DataGridSortMenuProps<TData>
	extends React.ComponentProps<typeof PopoverContent> {
	disabled?: boolean;
	table: Table<TData>;
}

export function DataGridSortMenu<TData>({
	table,
	disabled,
	...props
}: DataGridSortMenuProps<TData>) {
	const dir = useDirection();
	const id = React.useId();
	const labelId = React.useId();
	const descriptionId = React.useId();
	const [open, setOpen] = React.useState(false);
	const addButtonRef = React.useRef<HTMLButtonElement>(null);

	const sorting = table.getState().sorting;
	const onSortingChange = table.setSorting;

	const { columnLabels, columns } = React.useMemo(() => {
		const labels = new Map<string, string>();
		const sortingIds = new Set(sorting.map((s) => s.id));
		const availableColumns: { id: string; label: string }[] = [];

		for (const column of table.getAllColumns()) {
			if (!column.getCanSort()) {
				continue;
			}

			const label = column.columnDef.meta?.label ?? column.id;
			labels.set(column.id, label);

			if (!sortingIds.has(column.id)) {
				availableColumns.push({ id: column.id, label });
			}
		}

		return {
			columnLabels: labels,
			columns: availableColumns,
		};
	}, [sorting, table]);

	const onSortAdd = React.useCallback(() => {
		const firstColumn = columns[0];
		if (!firstColumn) {
			return;
		}

		onSortingChange((prevSorting) => [
			...prevSorting,
			{ id: firstColumn.id, desc: false },
		]);
	}, [columns, onSortingChange]);

	const onSortUpdate = React.useCallback(
		(sortId: string, updates: Partial<ColumnSort>) => {
			onSortingChange((prevSorting) => {
				if (!prevSorting) {
					return prevSorting;
				}
				return prevSorting.map((sort) =>
					sort.id === sortId ? { ...sort, ...updates } : sort
				);
			});
		},
		[onSortingChange]
	);

	const onSortRemove = React.useCallback(
		(sortId: string) => {
			onSortingChange((prevSorting) =>
				prevSorting.filter((item) => item.id !== sortId)
			);
		},
		[onSortingChange]
	);

	const onSortingReset = React.useCallback(
		() => onSortingChange(table.initialState.sorting),
		[onSortingChange, table.initialState.sorting]
	);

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
				event.key.toLowerCase() === SORT_SHORTCUT_KEY &&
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
				REMOVE_SORT_SHORTCUTS.has(event.key.toLowerCase()) &&
				sorting.length > 0
			) {
				event.preventDefault();
				onSortingReset();
			}
		},
		[sorting.length, onSortingReset]
	);

	return (
		<Sortable
			getItemValue={(item) => item.id}
			onValueChange={onSortingChange}
			value={sorting}
		>
			<Popover onOpenChange={setOpen} open={open}>
				<PopoverTrigger
					render={
						<Button
							className="font-normal"
							dir={dir}
							disabled={disabled}
							onKeyDown={onTriggerKeyDown}
							size="sm"
							variant="outline"
						/>
					}
				>
					<ArrowDownUp className="text-muted-foreground" />
					Sort
					{sorting.length > 0 && (
						<Badge
							className="h-[18.24px] rounded-[3.2px] px-[5.12px] font-mono font-normal text-[10.4px]"
							variant="secondary"
						>
							{sorting.length}
						</Badge>
					)}
				</PopoverTrigger>
				<PopoverContent
					aria-describedby={descriptionId}
					aria-labelledby={labelId}
					className="flex w-full max-w-(--radix-popover-content-available-width) flex-col gap-3.5 p-4 sm:min-w-[380px]"
					dir={dir}
					{...props}
				>
					<div className="flex flex-col gap-1">
						<h4 className="font-medium leading-none" id={labelId}>
							{sorting.length > 0 ? "Sort by" : "No sorting applied"}
						</h4>
						<p
							className={cn(
								"text-muted-foreground text-sm",
								sorting.length > 0 && "sr-only"
							)}
							id={descriptionId}
						>
							{sorting.length > 0
								? "Modify sorting to organize your rows."
								: "Add sorting to organize your rows."}
						</p>
					</div>
					{sorting.length > 0 && (
						<SortableContent
							render={
								// biome-ignore lint/a11y/useSemanticElements: SortableContent render prop requires div; role="list" is correct ARIA for a sortable sort list
								<div
									className="flex max-h-[300px] flex-col gap-2 overflow-y-auto p-1"
									role="list"
								/>
							}
						>
							{sorting.map((sort) => (
								<DataTableSortItem
									columnLabels={columnLabels}
									columns={columns}
									dir={dir}
									key={sort.id}
									onSortRemove={onSortRemove}
									onSortUpdate={onSortUpdate}
									sort={sort}
									sortItemId={`${id}-sort-${sort.id}`}
								/>
							))}
						</SortableContent>
					)}
					<div className="flex w-full items-center gap-2">
						<Button
							className="rounded"
							disabled={columns.length === 0}
							onClick={onSortAdd}
							ref={addButtonRef}
							size="sm"
						>
							Add sort
						</Button>
						{sorting.length > 0 && (
							<Button
								className="rounded"
								onClick={onSortingReset}
								size="sm"
								variant="outline"
							>
								Reset sorting
							</Button>
						)}
					</div>
				</PopoverContent>
			</Popover>
			<SortableOverlay>
				<div className="flex items-center gap-2" dir={dir}>
					<div className="h-8 w-44 rounded-sm bg-primary/10" />
					<div className="h-8 w-24 rounded-sm bg-primary/10" />
					<div className="size-8 shrink-0 rounded-sm bg-primary/10" />
					<div className="size-8 shrink-0 rounded-sm bg-primary/10" />
				</div>
			</SortableOverlay>
		</Sortable>
	);
}

interface DataTableSortItemProps {
	columnLabels: Map<string, string>;
	columns: { id: string; label: string }[];
	dir: "ltr" | "rtl";
	onSortRemove: (sortId: string) => void;
	onSortUpdate: (sortId: string, updates: Partial<ColumnSort>) => void;
	sort: ColumnSort;
	sortItemId: string;
}

function DataTableSortItem({
	sort,
	sortItemId,
	dir,
	columns,
	columnLabels,
	onSortUpdate,
	onSortRemove,
}: DataTableSortItemProps) {
	const fieldListboxId = `${sortItemId}-field-listbox`;
	const fieldTriggerId = `${sortItemId}-field-trigger`;
	const directionListboxId = `${sortItemId}-direction-listbox`;

	const [showFieldSelector, setShowFieldSelector] = React.useState(false);
	const [showDirectionSelector, setShowDirectionSelector] =
		React.useState(false);

	const onItemKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (
				event.target instanceof HTMLInputElement ||
				event.target instanceof HTMLTextAreaElement
			) {
				return;
			}

			if (showFieldSelector || showDirectionSelector) {
				return;
			}

			if (REMOVE_SORT_SHORTCUTS.has(event.key.toLowerCase())) {
				event.preventDefault();
				onSortRemove(sort.id);
			}
		},
		[sort.id, showFieldSelector, showDirectionSelector, onSortRemove]
	);

	return (
		<SortableItem
			render={
				// biome-ignore lint/a11y/useSemanticElements lint/a11y/noNoninteractiveElementInteractions: SortableItem render prop requires div; role="listitem" with onKeyDown is needed for sortable row keyboard navigation
				<div
					className="flex items-center gap-2"
					id={sortItemId}
					onKeyDown={onItemKeyDown}
					role="listitem"
					tabIndex={-1}
				/>
			}
			value={sort.id}
		>
			<Popover onOpenChange={setShowFieldSelector} open={showFieldSelector}>
				<PopoverTrigger
					render={
						<Button
							aria-controls={fieldListboxId}
							className="w-44 justify-between rounded font-normal"
							id={fieldTriggerId}
							size="sm"
							variant="outline"
						/>
					}
				>
					<span className="truncate">{columnLabels.get(sort.id)}</span>
					<ChevronsUpDown className="opacity-50" />
				</PopoverTrigger>
				<PopoverContent
					className="w-(--radix-popover-trigger-width) p-0"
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
										onSelect={(value) => onSortUpdate(sort.id, { id: value })}
										value={column.id}
									>
										<span className="truncate">{column.label}</span>
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
			<Select
				onOpenChange={setShowDirectionSelector}
				onValueChange={(value: SortDirection) =>
					onSortUpdate(sort.id, { desc: value === "desc" })
				}
				open={showDirectionSelector}
				value={sort.desc ? "desc" : "asc"}
			>
				<SelectTrigger
					aria-controls={directionListboxId}
					className="w-24 rounded"
					size="sm"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent
					className="min-w-(--radix-select-trigger-width)"
					id={directionListboxId}
				>
					{SORT_ORDERS.map((order) => (
						<SelectItem key={order.value} value={order.value}>
							{order.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Button
				aria-controls={sortItemId}
				className="size-8 shrink-0 rounded"
				onClick={() => onSortRemove(sort.id)}
				size="icon"
				variant="outline"
			>
				<Trash2 />
			</Button>
			<SortableItemHandle
				render={
					<Button
						className="size-8 shrink-0 rounded"
						size="icon"
						variant="outline"
					/>
				}
			>
				<GripVertical />
			</SortableItemHandle>
		</SortableItem>
	);
}
