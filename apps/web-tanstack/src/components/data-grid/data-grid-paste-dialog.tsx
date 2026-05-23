"use client";

import type { TableMeta } from "@tanstack/react-table";
import * as React from "react";
import { Button } from "@updatenight/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@updatenight/ui/components/dialog";
import { Label } from "@updatenight/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@updatenight/ui/components/radio-group";
import { useAsRef } from "@/hooks/use-as-ref";
import type { PasteDialogState } from "@/types/data-grid";

interface DataGridPasteDialogProps<TData> {
  tableMeta: TableMeta<TData>;
  pasteDialog: PasteDialogState;
}

export function DataGridPasteDialog<TData>({
  tableMeta,
  pasteDialog,
}: DataGridPasteDialogProps<TData>) {
  const onPasteDialogOpenChange = tableMeta?.onPasteDialogOpenChange;
  const onCellsPaste = tableMeta?.onCellsPaste;

  if (!pasteDialog.open) return null;

  return (
    <PasteDialog
      pasteDialog={pasteDialog}
      onPasteDialogOpenChange={onPasteDialogOpenChange}
      onCellsPaste={onCellsPaste}
    />
  );
}

interface PasteDialogProps
  extends Pick<TableMeta<unknown>, "onPasteDialogOpenChange" | "onCellsPaste">,
    Required<Pick<TableMeta<unknown>, "pasteDialog">> {}

const PasteDialog = React.memo(PasteDialogImpl, (prev, next) => {
  if (prev.pasteDialog.open !== next.pasteDialog.open) return false;
  if (!next.pasteDialog.open) return true;
  if (prev.pasteDialog.rowsNeeded !== next.pasteDialog.rowsNeeded) return false;

  return true;
});

function PasteDialogImpl({
  pasteDialog,
  onPasteDialogOpenChange,
  onCellsPaste,
}: PasteDialogProps) {
  const propsRef = useAsRef({
    onPasteDialogOpenChange,
    onCellsPaste,
  });

  const expandValueRef = React.useRef<string>("expand");

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      propsRef.current.onPasteDialogOpenChange?.(open);
    },
    [propsRef],
  );

  const onCancel = React.useCallback(() => {
    propsRef.current.onPasteDialogOpenChange?.(false);
  }, [propsRef]);

  const onContinue = React.useCallback(() => {
    propsRef.current.onCellsPaste?.(expandValueRef.current === "expand");
  }, [propsRef]);

  return (
    <Dialog open={pasteDialog.open} onOpenChange={onOpenChange}>
      <DialogContent data-grid-popover="">
        <DialogHeader>
          <DialogTitle>Do you want to add more rows?</DialogTitle>
          <DialogDescription>
            We need <strong>{pasteDialog.rowsNeeded}</strong> additional row
            {pasteDialog.rowsNeeded !== 1 ? "s" : ""} to paste everything from
            your clipboard.
          </DialogDescription>
        </DialogHeader>
        <RadioGroup
          defaultValue="expand"
          onValueChange={(value) => { expandValueRef.current = value; }}
          className="flex flex-col gap-3 py-1"
        >
          <div className="flex cursor-pointer items-start gap-3">
            <RadioGroupItem value="expand" id="paste-expand" className="mt-0.5" />
            <Label htmlFor="paste-expand" className="flex flex-col gap-1 cursor-pointer font-normal">
              <span className="font-medium text-sm leading-none">
                Create new rows
              </span>
              <span className="text-muted-foreground text-sm font-normal">
                Add {pasteDialog.rowsNeeded} new row
                {pasteDialog.rowsNeeded !== 1 ? "s" : ""} to the table and paste
                all data
              </span>
            </Label>
          </div>
          <div className="flex cursor-pointer items-start gap-3">
            <RadioGroupItem value="no-expand" id="paste-no-expand" className="mt-0.5" />
            <Label htmlFor="paste-no-expand" className="flex flex-col gap-1 cursor-pointer font-normal">
              <span className="font-medium text-sm leading-none">
                Keep current rows
              </span>
              <span className="text-muted-foreground text-sm font-normal">
                Paste only what fits in the existing rows
              </span>
            </Label>
          </div>
        </RadioGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={onContinue}>Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
