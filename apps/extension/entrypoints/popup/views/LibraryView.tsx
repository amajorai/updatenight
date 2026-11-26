import { useCallback, useEffect, useState } from "react";
import { getLibrary, unsaveByEntryId } from "@/lib/api";
import { getCatalogEntryUrl } from "@/lib/catalog";
import type { SavedEntry } from "@/lib/types";
import { LoadError } from "./LoadError";

export function LibraryView() {
  const [saves, setSaves] = useState<SavedEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setSaves(await getLibrary());
    } catch {
      setSaves([]);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  async function handleUnsave(save: SavedEntry) {
    if (!save.entryId) return;
    const id = save.entryId._id;
    try {
      await unsaveByEntryId(id);
      setSaves((s) => s.filter((x) => x._id !== save._id));
    } catch {}
  }

  function openEntry(save: SavedEntry) {
    if (!save.entryId) return;
    const { kind, slug } = save.entryId;
    const url = getCatalogEntryUrl(kind, slug);
    if (url) {
      browser.tabs.create({ url });
    }
  }

  if (loading) {
    return (
      <div className="loading-row">
        <div className="spinner" />
      </div>
    );
  }

  if (error) {
    return <LoadError message="Library failed to load. Try again." onRetry={() => void loadLibrary()} />;
  }

  if (saves.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📚</div>
        <div>Library is empty</div>
        <div className="empty-text">Save tools from the Search tab</div>
      </div>
    );
  }

  return (
    <div className="library-list">
      {saves.map((save) => {
        const entry = save.entryId;
        if (!entry) return null;
        return (
          <div
            key={save._id}
            className="entry-card"
            onClick={() => openEntry(save)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && openEntry(save)}
          >
            {entry.ogImage ? (
              <img className="entry-img" src={entry.ogImage} alt="" />
            ) : (
              <div className="entry-img-placeholder">
                {entry.kind === "tool" ? "🔧" : entry.kind === "skill" ? "⚡" : "🔌"}
              </div>
            )}
            <div className="entry-info">
              <div className="entry-name">{entry.name}</div>
              <div className="entry-tagline">{entry.tagline}</div>
              <div className="entry-meta">
                <span className="kind-badge">{entry.kind}</span>
                {save.tags?.map((tag) => (
                  <span key={tag} className="kind-badge" style={{ background: "var(--surface2)", color: "var(--text2)" }}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="save-btn saved"
              onClick={(e) => { e.stopPropagation(); handleUnsave(save); }}
              title="Remove from library"
            >
              ★
            </button>
          </div>
        );
      })}
    </div>
  );
}
