"use client";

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
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import type { CellSelectOption } from "@updatenight/ui/lib/data-grid/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Check } from "lucide-react";
import type * as React from "react";

interface DataGridFilterSelectInputProps {
	dir: "ltr" | "rtl";
	inputId: string;
	isMultiValueOperator: boolean;
	onValueChange: (value: string | number | string[] | undefined) => void;
	placeholder: string;
	selectOptions: CellSelectOption[];
	setShowValueSelector: React.Dispatch<React.SetStateAction<boolean>>;
	showValueSelector: boolean;
	value: string | number | string[] | undefined;
}

export function DataGridFilterSelectInput({
	dir,
	inputId,
	isMultiValueOperator,
	onValueChange,
	placeholder,
	selectOptions,
	setShowValueSelector,
	showValueSelector,
	value,
}: DataGridFilterSelectInputProps) {
	const inputListboxId = `${inputId}-listbox`;

	if (isMultiValueOperator) {
		const selectedValues = Array.isArray(value) ? value : [];
		const selectedOptions = selectOptions.filter((option) =>
			selectedValues.includes(option.value)
		);

		const selectedOptionsWithIcons = selectedOptions.filter(
			(selectedOption) => selectedOption.icon
		);

		return (
			<PopoverDrawer
				onOpenChange={setShowValueSelector}
				open={showValueSelector}
			>
				<PopoverDrawerTrigger
					render={
						<Button
							aria-controls={inputListboxId}
							className="h-8 w-full justify-start rounded font-normal"
							dir={dir}
							id={inputId}
							size="sm"
							variant="outline"
						/>
					}
				>
					{selectedOptions.length === 0 ? (
						<span className="text-muted-foreground">{placeholder}</span>
					) : (
						<>
							{selectedOptionsWithIcons.length > 0 && (
								<div className="flex items-center -space-x-2 rtl:space-x-reverse">
									{selectedOptionsWithIcons.map(
										(selectedOption) =>
											selectedOption.icon && (
												<div
													className="rounded-full border bg-background p-0.5"
													key={selectedOption.value}
												>
													<selectedOption.icon className="size-3.5" />
												</div>
											)
									)}
								</div>
							)}
							<span className="truncate">
								{selectedOptions.length > 1
									? `${selectedOptions.length} selected`
									: selectedOptions[0]?.label}
							</span>
						</>
					)}
				</PopoverDrawerTrigger>
				<PopoverDrawerContent
					align="start"
					className="w-48 p-0"
					dir={dir}
					id={inputListboxId}
				>
					<Command>
						<CommandInput placeholder="Search options..." />
						<CommandList>
							<CommandEmpty>No options found.</CommandEmpty>
							<CommandGroup>
								{selectOptions.map((option) => {
									const isSelected = selectedValues.includes(option.value);
									return (
										<CommandItem
											key={option.value}
											onSelect={() => {
												const newValues = isSelected
													? selectedValues.filter((v) => v !== option.value)
													: [...selectedValues, option.value];
												onValueChange(
													newValues.length > 0 ? newValues : undefined
												);
											}}
											value={option.value}
										>
											{option.icon && <option.icon />}
											<span className="truncate">{option.label}</span>
											{option.count && (
												<span className="ms-auto font-mono text-xs">
													{option.count}
												</span>
											)}
											<Check
												className={cn(
													"ms-auto",
													isSelected ? "opacity-100" : "opacity-0"
												)}
											/>
										</CommandItem>
									);
								})}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverDrawerContent>
			</PopoverDrawer>
		);
	}

	const selectedOption = selectOptions.find(
		(opt) => opt.value === (value as string)
	);

	return (
		<PopoverDrawer onOpenChange={setShowValueSelector} open={showValueSelector}>
			<PopoverDrawerTrigger
				render={
					<Button
						aria-controls={inputListboxId}
						className="h-8 w-full justify-start rounded font-normal"
						dir={dir}
						id={inputId}
						size="sm"
						variant="outline"
					/>
				}
			>
				{selectedOption ? (
					<>
						{selectedOption.icon && <selectedOption.icon />}
						<span className="truncate">{selectedOption.label}</span>
					</>
				) : (
					<span className="text-muted-foreground">{placeholder}</span>
				)}
			</PopoverDrawerTrigger>
			<PopoverDrawerContent
				align="start"
				className="w-[200px] p-0"
				dir={dir}
				id={inputListboxId}
			>
				<Command>
					<CommandInput placeholder="Search options..." />
					<CommandList>
						<CommandEmpty>No options found.</CommandEmpty>
						<CommandGroup>
							{selectOptions.map((option) => (
								<CommandItem
									key={option.value}
									onSelect={() => {
										onValueChange(option.value);
										setShowValueSelector(false);
									}}
									value={option.value}
								>
									{option.icon && <option.icon />}
									<span className="truncate">{option.label}</span>
									{option.count && (
										<span className="ms-auto font-mono text-xs">
											{option.count}
										</span>
									)}
									<Check
										className={cn(
											"ms-auto",
											value === option.value ? "opacity-100" : "opacity-0"
										)}
									/>
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
