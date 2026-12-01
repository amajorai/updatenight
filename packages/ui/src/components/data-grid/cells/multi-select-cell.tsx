"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
} from "@updatenight/ui/components/command";
import { CellBadgeList } from "@updatenight/ui/components/data-grid/cells/cell-badge-list";
import { CellEditorPopover } from "@updatenight/ui/components/data-grid/cells/cell-editor-popover";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import {
	useCellDraft,
	useCellEditing,
	useEditingSession,
	useEditingStart,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { useBadgeOverflow } from "@updatenight/ui/hooks/use-badge-overflow";
import { getLineCount } from "@updatenight/ui/lib/data-grid/layout";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, X } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

export function MultiSelectCell<TData>(props: DataGridCellProps<TData>) {
	const { cell, columnId, isEditing, rowHeight, rowIndex } = props;
	const cellValue = React.useMemo(
		() => (cell.getValue() as string[]) ?? [],
		[cell]
	);
	const [selectedValues, setSelectedValues] = useCellDraft(
		cellValue,
		(source) => source
	);
	const [searchValue, setSearchValue] = React.useState("");
	const containerRef = React.useRef<HTMLDivElement>(null);
	const inputRef = React.useRef<HTMLInputElement>(null);
	const cellOpts = cell.column.columnDef.meta?.cell;
	const options = React.useMemo(
		() => (cellOpts?.variant === "multi-select" ? cellOpts.options : []),
		[cellOpts]
	);
	const optionByValue = React.useMemo(
		() => new Map(options.map((option) => [option.value, option])),
		[options]
	);

	useEditingSession(isEditing, rowIndex, columnId, () => setSearchValue(""));

	const { onOpenChange, onWrapperKeyDown, saveValue, stopEditing } =
		useCellEditing(props, {
			onCancel: () => {
				setSelectedValues(cellValue);
				stopEditing();
			},
		});

	/** Applies a change to the selected values, saves it and keeps the search focused. */
	const updateValues = React.useCallback(
		(update: (current: string[]) => string[] | null) => {
			let newValues: string[] | null = null;
			setSelectedValues((current) => {
				newValues = update(current);
				return newValues ?? current;
			});
			queueMicrotask(() => {
				if (newValues !== null) {
					saveValue(newValues);
				}
				inputRef.current?.focus();
			});
		},
		[setSelectedValues, saveValue]
	);

	const onValueChange = React.useCallback(
		(value: string) => {
			if (props.readOnly) {
				return;
			}
			updateValues((current) =>
				current.includes(value)
					? current.filter((v) => v !== value)
					: [...current, value]
			);
			setSearchValue("");
		},
		[props.readOnly, updateValues]
	);

	const removeValue = React.useCallback(
		(valueToRemove: string, event?: React.MouseEvent) => {
			if (props.readOnly) {
				return;
			}
			event?.stopPropagation();
			event?.preventDefault();
			updateValues((current) => current.filter((v) => v !== valueToRemove));
		},
		[props.readOnly, updateValues]
	);

	const clearAll = React.useCallback(() => {
		if (props.readOnly) {
			return;
		}
		updateValues(() => []);
	}, [props.readOnly, updateValues]);

	useEditingStart(isEditing, () => {
		requestAnimationFrame(() => {
			inputRef.current?.focus();
		});
	});

	const onInputKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			if (event.key === "Backspace" && searchValue === "") {
				event.preventDefault();
				updateValues((current) =>
					current.length === 0 ? null : current.slice(0, -1)
				);
			}
			if (event.key === "Escape") {
				event.stopPropagation();
			}
		},
		[searchValue, updateValues]
	);

	const displayLabels = selectedValues
		.map((val) => optionByValue.get(val)?.label ?? val)
		.filter(Boolean);

	const selectedValuesSet = React.useMemo(
		() => new Set(selectedValues),
		[selectedValues]
	);

	const lineCount = getLineCount(rowHeight);

	const { visibleItems: visibleLabels, hiddenCount: hiddenBadgeCount } =
		useBadgeOverflow({
			items: displayLabels,
			getLabel: (label) => label,
			containerRef,
			lineCount,
		});

	return (
		<DataGridCellWrapper<TData>
			{...props}
			onKeyDown={onWrapperKeyDown}
			ref={containerRef}
		>
			{isEditing ? (
				<CellEditorPopover
					className="w-[300px]"
					containerRef={containerRef}
					onOpenChange={onOpenChange}
					open={isEditing}
				>
					<Command className="**:data-[slot=command-input-wrapper]:h-auto **:data-[slot=command-input-wrapper]:border-none **:data-[slot=command-input-wrapper]:p-0 [&_[data-slot=command-input-wrapper]_svg]:hidden">
						<div className="flex min-h-9 flex-wrap items-center gap-1 border-b px-3 py-1.5">
							{selectedValues.map((value) => {
								const label = optionByValue.get(value)?.label ?? value;

								return (
									<Badge
										className="gap-1 px-1.5 py-px"
										key={value}
										variant="secondary"
									>
										{label}
										<Button
											className="h-3 w-3 rounded-sm p-0"
											onClick={(event) => removeValue(value, event)}
											onPointerDown={(event) => {
												event.preventDefault();
												event.stopPropagation();
											}}
											variant="ghost"
										>
											<X className="size-3" />
										</Button>
									</Badge>
								);
							})}
							<CommandInput
								className="h-auto flex-1 p-0"
								onKeyDown={onInputKeyDown}
								onValueChange={setSearchValue}
								placeholder="Search..."
								ref={inputRef}
								value={searchValue}
							/>
						</div>
						<CommandList className="max-h-full">
							<CommandEmpty>No options found.</CommandEmpty>
							<CommandGroup className="max-h-[300px] scroll-py-1 overflow-y-auto overflow-x-hidden">
								{options.map((option) => {
									const isSelected = selectedValuesSet.has(option.value);

									return (
										<CommandItem
											key={option.value}
											onSelect={() => onValueChange(option.value)}
											value={option.label}
										>
											<div
												className={cn(
													"flex size-4 items-center justify-center rounded-sm border border-primary",
													isSelected
														? "bg-primary text-primary-foreground"
														: "opacity-50 [&_svg]:invisible"
												)}
											>
												<Check className="size-3" />
											</div>
											<span>{option.label}</span>
										</CommandItem>
									);
								})}
							</CommandGroup>
							{selectedValues.length > 0 && (
								<>
									<CommandSeparator />
									<CommandGroup>
										<CommandItem
											className="justify-center text-muted-foreground"
											onSelect={clearAll}
										>
											Clear all
										</CommandItem>
									</CommandGroup>
								</>
							)}
						</CommandList>
					</Command>
				</CellEditorPopover>
			) : null}
			{displayLabels.length > 0 ? (
				<CellBadgeList hiddenCount={hiddenBadgeCount}>
					{visibleLabels.map((label, index) => (
						<Badge
							className="px-1.5 py-px"
							key={selectedValues[index]}
							variant="secondary"
						>
							{label}
						</Badge>
					))}
				</CellBadgeList>
			) : null}
		</DataGridCellWrapper>
	);
}
