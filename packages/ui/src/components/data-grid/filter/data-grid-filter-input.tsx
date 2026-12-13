"use client";

import type { Column } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import { Calendar } from "@updatenight/ui/components/calendar";
import { DataGridFilterSelectInput } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-select-input";
import { Input } from "@updatenight/ui/components/input";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { useDebouncedCallback } from "@updatenight/ui/hooks/use-debounced-callback";
import type { FilterOperator } from "@updatenight/ui/lib/data-grid/types";
import { formatDate } from "@updatenight/ui/lib/format";
import { cn } from "@updatenight/ui/lib/utils";
import { CalendarIcon } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

const FILTER_DEBOUNCE_MS = 300;

interface DataGridFilterInputProps<TData> {
	column: Column<TData>;
	dir: "ltr" | "rtl";
	endValue?: string | number;
	inputId: string;
	onEndValueChange?: (value: string | number | string[] | undefined) => void;
	onValueChange: (value: string | number | string[] | undefined) => void;
	operator: FilterOperator;
	placeholder?: string;
	value: string | number | string[] | undefined;
	variant: string;
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: filter input handles all column variant types
export function DataGridFilterInput<TData>({
	variant,
	operator,
	dir,
	placeholder = "Value",
	value,
	endValue,
	column,
	inputId,
	onValueChange,
	onEndValueChange,
}: DataGridFilterInputProps<TData>) {
	const [showValueSelector, setShowValueSelector] = React.useState(false);
	const [localValue, setLocalValue] = React.useState(value);
	const [localEndValue, setLocalEndValue] = React.useState(endValue);

	const debouncedOnChange = useDebouncedCallback(
		(newValue: string | number | string[] | undefined) => {
			onValueChange(newValue);
		},
		FILTER_DEBOUNCE_MS
	);

	const debouncedOnEndValueChange = useDebouncedCallback(
		(newValue: string | number | string[] | undefined) => {
			onEndValueChange?.(newValue);
		},
		FILTER_DEBOUNCE_MS
	);

	const cellVariant = column.columnDef.meta?.cell;

	const selectOptions = React.useMemo(
		() =>
			cellVariant?.variant === "select" ||
			cellVariant?.variant === "multi-select"
				? cellVariant.options
				: [],
		[cellVariant]
	);

	const isBetween = operator === "isBetween";

	if (variant === "number") {
		if (isBetween) {
			return (
				<div className="flex gap-2">
					<Input
						className="h-8 w-full flex-1 rounded"
						id={inputId}
						inputMode="numeric"
						onChange={(event) => {
							const val = event.target.value;
							const newValue = val === "" ? undefined : Number(val);
							setLocalValue(newValue);
							debouncedOnChange(newValue);
						}}
						placeholder="Start"
						type="number"
						value={(localValue as number | undefined) ?? ""}
					/>
					<Input
						className="h-8 w-full flex-1 rounded"
						id={`${inputId}-end`}
						inputMode="numeric"
						onChange={(event) => {
							const val = event.target.value;
							const newValue = val === "" ? undefined : Number(val);
							setLocalEndValue(newValue);
							debouncedOnEndValueChange(newValue);
						}}
						placeholder="End"
						type="number"
						value={(localEndValue as number | undefined) ?? ""}
					/>
				</div>
			);
		}

		return (
			<Input
				className="h-8 w-full rounded"
				id={inputId}
				inputMode="numeric"
				onChange={(event) => {
					const val = event.target.value;
					const newValue = val === "" ? undefined : Number(val);
					setLocalValue(newValue);
					debouncedOnChange(newValue);
				}}
				placeholder={placeholder}
				type="number"
				value={(localValue as number | undefined) ?? ""}
			/>
		);
	}

	if (variant === "date") {
		const inputListboxId = `${inputId}-listbox`;

		if (isBetween) {
			const startDate =
				localValue && typeof localValue === "string"
					? new Date(localValue)
					: undefined;
			const endDate =
				localEndValue && typeof localEndValue === "string"
					? new Date(localEndValue)
					: undefined;

			const isSameDate =
				startDate &&
				endDate &&
				startDate.toDateString() === endDate.toDateString();

			let displayValue: string;
			if (startDate && endDate && !isSameDate) {
				displayValue = `${formatDate(startDate, { month: "short" })} - ${formatDate(endDate, { month: "short" })}`;
			} else if (startDate) {
				displayValue = formatDate(startDate, { month: "short" });
			} else {
				displayValue = "Pick a range";
			}

			let calendarSelected: { from: Date; to?: Date } | undefined;
			if (startDate && endDate) {
				calendarSelected = { from: startDate, to: endDate };
			} else if (startDate) {
				calendarSelected = { from: startDate, to: startDate };
			}

			return (
				<PopoverDrawer
					onOpenChange={setShowValueSelector}
					open={showValueSelector}
				>
					<PopoverDrawerTrigger
						render={
							<Button
								aria-controls={inputListboxId}
								className={cn(
									"h-8 w-full justify-start rounded font-normal",
									!startDate && "text-muted-foreground"
								)}
								dir={dir}
								id={inputId}
								size="sm"
								variant="outline"
							/>
						}
					>
						<CalendarIcon />
						<span className="truncate">{displayValue}</span>
					</PopoverDrawerTrigger>
					<PopoverDrawerContent
						align="start"
						className="w-auto p-0"
						dir={dir}
						id={inputListboxId}
					>
						<Calendar
							autoFocus
							captionLayout="dropdown"
							mode="range"
							onSelect={(range) => {
								const fromValue = range?.from
									? range.from.toISOString()
									: undefined;
								const toValue = range?.to ? range.to.toISOString() : undefined;
								setLocalValue(fromValue);
								setLocalEndValue(toValue);
								onValueChange(fromValue);
								onEndValueChange?.(toValue);
							}}
							selected={calendarSelected}
						/>
					</PopoverDrawerContent>
				</PopoverDrawer>
			);
		}

		const dateValue =
			localValue && typeof localValue === "string"
				? new Date(localValue)
				: undefined;

		return (
			<PopoverDrawer
				onOpenChange={setShowValueSelector}
				open={showValueSelector}
			>
				<PopoverDrawerTrigger
					render={
						<Button
							aria-controls={inputListboxId}
							className={cn(
								"h-8 w-full justify-start rounded font-normal",
								!dateValue && "text-muted-foreground"
							)}
							dir={dir}
							id={inputId}
							size="sm"
							variant="outline"
						/>
					}
				>
					<CalendarIcon />
					<span className="truncate">
						{dateValue
							? formatDate(dateValue, { month: "short" })
							: "Pick a date"}
					</span>
				</PopoverDrawerTrigger>
				<PopoverDrawerContent
					align="start"
					className="w-auto p-0"
					dir={dir}
					id={inputListboxId}
				>
					<Calendar
						autoFocus
						captionLayout="dropdown"
						mode="single"
						onSelect={(date) => {
							const newValue = date ? date.toISOString() : undefined;
							setLocalValue(newValue);
							onValueChange(newValue);
							setShowValueSelector(false);
						}}
						selected={dateValue}
					/>
				</PopoverDrawerContent>
			</PopoverDrawer>
		);
	}

	const isSelectVariant = variant === "select" || variant === "multi-select";
	const isMultiValueOperator =
		operator === "isAnyOf" || operator === "isNoneOf";

	if (isSelectVariant && selectOptions.length > 0) {
		return (
			<DataGridFilterSelectInput
				dir={dir}
				inputId={inputId}
				isMultiValueOperator={isMultiValueOperator}
				onValueChange={onValueChange}
				placeholder={placeholder}
				selectOptions={selectOptions}
				setShowValueSelector={setShowValueSelector}
				showValueSelector={showValueSelector}
				value={value}
			/>
		);
	}

	if (isBetween) {
		return (
			<div className="flex gap-2">
				<Input
					className="h-8 w-full flex-1 rounded"
					id={inputId}
					onChange={(event) => {
						const val = event.target.value;
						const newValue = val === "" ? undefined : val;
						setLocalValue(newValue);
						debouncedOnChange(newValue);
					}}
					placeholder="Start"
					type="text"
					value={(localValue as string | undefined) ?? ""}
				/>
				<Input
					className="h-8 w-full flex-1 rounded"
					id={`${inputId}-end`}
					onChange={(event) => {
						const val = event.target.value;
						const newValue = val === "" ? undefined : val;
						setLocalEndValue(newValue);
						debouncedOnEndValueChange(newValue);
					}}
					placeholder="End"
					type="text"
					value={(localEndValue as string | undefined) ?? ""}
				/>
			</div>
		);
	}

	return (
		<Input
			className="h-8 w-full rounded"
			id={inputId}
			onChange={(event) => {
				const val = event.target.value;
				const newValue = val === "" ? undefined : val;
				setLocalValue(newValue);
				debouncedOnChange(newValue);
			}}
			placeholder={placeholder}
			type="text"
			value={(localValue as string | undefined) ?? ""}
		/>
	);
}
