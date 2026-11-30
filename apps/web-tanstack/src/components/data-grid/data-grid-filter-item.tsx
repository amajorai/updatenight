"use client";

import type { ColumnFilter, Table } from "@tanstack/react-table";
import { Check, ChevronsUpDown, GripVertical, Trash2 } from "lucide-react";
import * as React from "react";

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
  SortableItem,
  SortableItemHandle,
} from "@updatenight/ui/components/sortable";
import { DataGridFilterInput } from "@/components/data-grid/data-grid-filter-input";
import {
  getDefaultOperator,
  getOperatorsForVariant,
} from "@/lib/data-grid-filters";
import { cn } from "@updatenight/ui/lib/utils";
import type { FilterOperator, FilterValue } from "@/types/data-grid";

export const REMOVE_FILTER_SHORTCUTS = new Set(["backspace", "delete"]);
const OPERATORS_WITHOUT_VALUE = new Set([
  "isEmpty",
  "isNotEmpty",
  "isTrue",
  "isFalse",
]);

interface DataGridFilterItemProps<TData> {
  filter: ColumnFilter;
  index: number;
  filterItemId: string;
  dir: "ltr" | "rtl";
  columns: { id: string; label: string }[];
  columnLabels: Map<string, string>;
  columnVariants: Map<string, string>;
  table: Table<TData>;
  onFilterUpdate: (filterId: string, updates: Partial<ColumnFilter>) => void;
  onFilterRemove: (filterId: string) => void;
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
    [filter.id, showFieldSelector, showOperatorSelector, onFilterRemove],
  );

  const onOperatorChange = React.useCallback(
    (newOperator: FilterOperator) => {
      onFilterUpdate(filter.id, {
        value: {
          operator: newOperator,
          value: filterValue?.value,
          endValue: filterValue?.endValue,
        },
      });
    },
    [filter.id, filterValue?.value, filterValue?.endValue, onFilterUpdate],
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
    [filter.id, operator, filterValue?.endValue, onFilterUpdate],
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
    [filter.id, operator, filterValue?.value, onFilterUpdate],
  );

  return (
    <SortableItem value={filter.id} render={<div role="listitem" id={filterItemId} tabIndex={-1} className="flex items-center gap-2" onKeyDown={onItemKeyDown} />}><div className="min-w-[72px] text-center">
                {index === 0 ? (
                  <span className="text-muted-foreground text-sm">Where</span>
                ) : (
                  <span className="text-muted-foreground text-sm">And</span>
                )}
              </div><Popover open={showFieldSelector} onOpenChange={setShowFieldSelector}>
                <PopoverTrigger render={<Button id={fieldTriggerId} aria-controls={fieldListboxId} dir={dir} variant="outline" size="sm" className="w-32 justify-between rounded font-normal" />}><span className="truncate">{columnLabels.get(filter.id)}</span><ChevronsUpDown className="opacity-50" /></PopoverTrigger>
                <PopoverContent
                  id={fieldListboxId}
                  dir={dir}
                  align="start"
                  className="w-40 p-0"
                >
                  <Command>
                    <CommandInput placeholder="Search fields..." />
                    <CommandList>
                      <CommandEmpty>No fields found.</CommandEmpty>
                      <CommandGroup>
                        {columns.map((column) => (
                          <CommandItem
                            key={column.id}
                            value={column.id}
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
                                    : f,
                                ),
                              );
                              setShowFieldSelector(false);
                            }}
                          >
                            <span className="truncate">{column.label}</span>
                            <Check
                              className={cn(
                                "ms-auto",
                                column.id === filter.id ? "opacity-100" : "opacity-0",
                              )}
                            />
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover><Select
                open={showOperatorSelector}
                onOpenChange={setShowOperatorSelector}
                value={operator}
                onValueChange={onOperatorChange}
              >
                <SelectTrigger
                  aria-controls={operatorListboxId}
                  size="sm"
                  className="w-32 rounded lowercase"
                >
                  <div className="truncate">
                    <SelectValue />
                  </div>
                </SelectTrigger>
                <SelectContent id={operatorListboxId}>
                  {operators.map((op) => (
                    <SelectItem key={op.value} value={op.value} className="lowercase">
                      {op.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select><div className="min-w-36 max-w-60 flex-1">
                {needsValue && column ? (
                  <DataGridFilterInput
                    key={filter.id}
                    variant={variant}
                    operator={operator}
                    column={column}
                    inputId={inputId}
                    dir={dir}
                    value={filterValue?.value}
                    endValue={filterValue?.endValue}
                    onValueChange={onValueChange}
                    onEndValueChange={onEndValueChange}
                  />
                ) : (
                  <div
                    id={inputId}
                    role="status"
                    aria-label={`${columnLabels.get(filter.id)} filter is empty`}
                    aria-live="polite"
                    className="h-8 w-full rounded border bg-transparent dark:bg-input/30"
                  />
                )}
              </div><Button
                aria-controls={filterItemId}
                variant="outline"
                size="icon"
                className="size-8 rounded"
                onClick={() => onFilterRemove(filter.id)}
              >
                <Trash2 />
              </Button><SortableItemHandle render={<Button variant="outline" size="icon" className="size-8 rounded" />}><GripVertical /></SortableItemHandle></SortableItem>
  );
}
