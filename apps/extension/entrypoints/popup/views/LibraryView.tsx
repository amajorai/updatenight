import { type FormEvent, useCallback, useEffect, useState } from "react";
import { domainOf, saveTypeLabel } from "@/lib/page-meta";
import { describeLibraryError, LIBRARY_URL, type LibraryItem, listLibraryItems } from "@/lib/self-library";
import { Icon } from "../Icon";
import { LoadError } from "./LoadError";
import { openTab, Thumb } from "./save-parts";

/** The newest saves of the private library, with a search, and a way to the full library. */
export function LibraryView() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      setItems(await listLibraryItems(q));
      setShown(q);
    } catch (err) {
      setItems([]);
      setError(describeLibraryError(err).detail.replace("Nothing was saved.", "").trim() || "Your library could not load.");
    } finally {
      setLoading(false);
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
          placeholder="Search your library"
          aria-label="Search your library"
          maxLength={200}
        />
        <button type="submit" className="btn-icon" aria-label="Search">
          <Icon name="search" size={15} />
        </button>
      </form>

      {loading ? (
        <div className="loading-row">
          <div className="spinner" role="status" aria-label="Loading your library" />
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={() => void load(shown)} />
      ) : items.length === 0 ? (
        <div className="empty-state">
          <Icon name="bookmark" size={22} />
          <div>{shown ? `Nothing in your library matches "${shown}"` : "Your library is empty"}</div>
          <div className="empty-text">
            {shown ? "Try other words." : "Open the Save tab on any page, or right-click a link, image or text."}
          </div>
        </div>
      ) : (
        <ul className="lib-list">
          {items.map((item) => (
            <li key={item._id}>
              <a className="lib-item" href={item.url} target="_blank" rel="noreferrer">
                <Thumb cover={item.cover} favicon={item.favicon} name={item.title || domainOf(item.url)} />
                <span className="lib-text">
                  <span className="lib-title">{item.title || item.url}</span>
                  <span className="lib-meta">
                    {saveTypeLabel(item.type)} · {item.siteName || domainOf(item.url)}
                    {item.folder ? ` · ${item.folder.name}` : ""}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <div className="lib-footer">
        <span className="sv-private">
          <Icon name="lock" size={14} />
          Private
        </span>
        <button type="button" className="btn-secondary" onClick={() => openTab(LIBRARY_URL)}>
          Open full library
          <Icon name="arrowUpRight" size={15} />
        </button>
      </div>
    </div>
  );
}
