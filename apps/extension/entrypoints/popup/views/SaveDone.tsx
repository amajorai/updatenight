import type { CSSProperties, RefObject } from "react";
import { domainOf, type PageMeta, saveTypeLabel } from "@/lib/page-meta";
import type { DirectoryMatch, SaveDraft } from "@/lib/save-flow";
import { LIBRARY_URL, type LibraryItem } from "@/lib/self-library";
import { Icon } from "../Icon";
import { openTab, savedWhen, Thumb } from "./save-parts";

interface SaveDoneProps {
  item: LibraryItem;
  already: boolean;
  /** The page was saved before, and what was new in this save is in it now. */
  added: boolean;
  draft: SaveDraft;
  meta: PageMeta;
  entry: DirectoryMatch | null;
  domain: string;
  folderName: string | null;
  style?: CSSProperties;
  primaryRef: RefObject<HTMLButtonElement | null>;
  undo?: { busy: boolean; error: string | null; run: () => void };
}

/** The popup after a save, or when the page is already in the library. */
export function SaveDone({ item, already, added, draft, meta, entry, domain, folderName, style, primaryRef, undo }: SaveDoneProps) {
  return (
    <div className="save-view" style={style}>
      <div className="save-scroll">
        <div className="sv-done" role="status" aria-live="polite">
          <div className="sv-done-mark" aria-hidden="true">
            <Icon name="check" size={18} />
          </div>
          <div className="sv-done-text">
            <p className="sv-done-title">{added ? "Added to your earlier save" : already ? "Already in Saved" : "Added to Saved"}</p>
            <p className="sv-muted">
              {already ? `Saved ${savedWhen(item.createdAt)}` : "Private. Only you and your agents can read it."}
            </p>
          </div>
        </div>

        <div className="sv-summary">
          <Thumb cover={item.cover ?? draft.cover} favicon={item.favicon ?? meta.favicon} name={item.title || domainOf(item.url)} />
          <div className="sv-summary-text">
            <p className="sv-summary-title">{item.title || draft.title}</p>
            <p className="sv-muted sv-one-line">{domain}</p>
          </div>
        </div>

        <dl className="sv-facts">
          <div>
            <dt>Folder</dt>
            <dd>
              <Icon name="folder" size={14} />
              {folderName ?? "No folder"}
            </dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{saveTypeLabel(item.type ?? draft.type)}</dd>
          </div>
          {item.tags?.length ? (
            <div>
              <dt>Tags</dt>
              <dd className="sv-fact-tags">
                {item.tags.map((t) => (
                  <span key={t} className="sv-tag sv-tag-static">
                    {t}
                  </span>
                ))}
              </dd>
            </div>
          ) : null}
          {item.note ? (
            <div>
              <dt>Note</dt>
              <dd className="sv-fact-note">{item.note}</dd>
            </div>
          ) : null}
          {item.entry || (entry && item.entryId === entry._id) ? (
            <div>
              <dt>Linked</dt>
              <dd>{item.entry?.name ?? entry?.name} in the directory</dd>
            </div>
          ) : null}
        </dl>

        {undo?.error && (
          <p className="sv-inline-error" role="alert">
            <Icon name="alert" size={14} />
            {undo.error}
          </p>
        )}
      </div>
      <div className="sv-footer">
        {undo && (
          <button type="button" className="btn-secondary" onClick={undo.run} disabled={undo.busy} aria-busy={undo.busy}>
            {undo.busy ? <span className="btn-spinner" aria-hidden="true" /> : <Icon name="undo" size={15} />}
            {undo.busy ? "Undoing" : "Undo"}
          </button>
        )}
        {already && (
          <span className="sv-private">
            <Icon name="lock" size={14} />
            Private
          </span>
        )}
        <button ref={primaryRef} type="button" className="btn-primary" onClick={() => openTab(LIBRARY_URL)}>
          Open in Saved
          <Icon name="arrowUpRight" size={15} />
        </button>
      </div>
    </div>
  );
}
