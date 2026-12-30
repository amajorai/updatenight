import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { listSaves, type SavedRow } from "@/lib/saved-list";
import { describeLoadError, LIBRARY_URL, LibraryApiError } from "@/lib/self-library";
import { Icon } from "../Icon";
import { LoadError } from "./LoadError";
import { LinkRows } from "./LinkRows";
import { openTab } from "./save-parts";

/** The newest saves of the private library, with a search, and a way to the full library. */
export function LibraryView({ onSignedOut }: { onSignedOut: () => void }) {
  const [items, setItems] = useState<SavedRow[]>([]);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The words of the last search, and its number: a slow older answer must not replace a newer one.
  const askedRef = useRef("");
  const loadRef = useRef(0);
  const signedOutRef = useRef(onSignedOut);
  signedOutRef.current = onSignedOut;

  const load = useCallback(async (q: string) => {
    askedRef.current = q;
    loadRef.current += 1;
    const mine = loadRef.current;
    setLoading(true);
    setError(null);
    try {
      const found = await listSaves(q);
      if (mine !== loadRef.current) return;
      setItems(found);
      setShown(q);
    } catch (err) {
      if (mine !== loadRef.current) return;
      if (err instanceof LibraryApiError && err.reason === "unauthorized") {
        signedOutRef.current();
        return;
      }
      setItems([]);
      setError(describeLoadError(err));
    } finally {
      if (mine === loadRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("");
  }, [load]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void load(query);
  }

  return (
    <div className="library-view">
      <form className="search-form" onSubmit={onSearch} role="search">
        <input
          type="search"
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your saves"
          aria-label="Search your saves"
          maxLength={200}
        />
        <button type="submit" className="btn-icon" aria-label="Search">
          <Icon name="search" size={15} />
        </button>
      </form>

      {loading ? (
        <div className="loading-row">
          <div className="spinner" role="status" aria-label="Loading your saves" />
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={() => void load(askedRef.current)} />
      ) : items.length === 0 ? (
        <div className="empty-state">
          <Icon name="bookmark" size={22} />
          <div>{shown ? `Nothing in Saved matches "${shown}"` : "Nothing saved yet"}</div>
          <div className="empty-text">
            {shown ? "Try other words." : "Open the Save tab on any page, or right-click a link, image or text."}
          </div>
        </div>
      ) : (
        <LinkRows rows={items} newTab />
      )}

      <div className="lib-footer">
        <span className="sv-private">
          <Icon name="lock" size={14} />
          Private
        </span>
        <button type="button" className="btn-secondary" onClick={() => openTab(LIBRARY_URL)}>
          Open Saved
          <Icon name="arrowUpRight" size={15} />
        </button>
      </div>
    </div>
  );
}
