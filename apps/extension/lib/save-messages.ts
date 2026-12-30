// Messages between the background worker and the in-page save toast.

export type SaveKind = "page" | "link" | "image" | "selection";

export type ToastPhase =
  | "saving"
  | "saved"
  | "already"
  | "error"
  | "offline"
  | "signed-out"
  | "removed"
  | "undo-failed";

export interface SaveToastMessage {
  type: "UN_SAVE_TOAST";
  requestId: string;
  phase: ToastPhase;
  kind: SaveKind;
  title: string;
  /** The cover, the saved image, or the page's favicon. */
  thumb?: string | null;
  favicon?: string | null;
  folderName?: string | null;
  itemId?: string;
  /** The page was saved already, and what was new in this save is in it now. */
  added?: boolean;
  /** Plain words under the heading (errors, already saved). */
  detail?: string;
  /** False when trying again cannot help: the card then has no Retry. */
  canRetry?: boolean;
  /** The saved selection, for selection saves. */
  quote?: string;
}

/** Background to page: read the page's metadata. */
export const READ_PAGE_META = "READ_PAGE_META";
/** Background to page: what was under the pointer at the last right-click. */
export const READ_CONTEXT_TARGET = "READ_CONTEXT_TARGET";

export interface ContextTarget {
  linkText: string | null;
  linkUrl: string | null;
  imageAlt: string | null;
  imageUrl: string | null;
}

/** Page to background. */
export type ToastActionMessage =
  | { type: "UN_TOAST_UNDO"; requestId: string; itemId: string }
  | { type: "UN_TOAST_RETRY"; requestId: string }
  | { type: "UN_TOAST_OPEN_LIBRARY" }
  | { type: "UN_TOAST_SIGN_IN" };

export const TOAST_HEADINGS: Record<SaveKind, string> = {
  page: "Added to Saved",
  link: "Link added to Saved",
  image: "Image added to Saved",
  selection: "Selection added to Saved",
};
