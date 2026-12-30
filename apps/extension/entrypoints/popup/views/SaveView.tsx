import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { sampleColour } from "@/lib/colour";
import { dropDraft, getDraft, keepDraft } from "@/lib/draft-store";
import { isPublicPage } from "@/lib/page-card";
import { type PageMeta, SAVE_TYPES, domainOf, isSavableUrl, saveTypeLabel, suggestTags } from "@/lib/page-meta";
import {
  buildSaveInput,
  type DirectoryMatch,
  draftFromMeta,
  findDirectoryEntry,
  readTabMeta,
  type SaveDraft,
  type TabLike,
} from "@/lib/save-flow";
import {
  deleteLibraryItem,
  describeLibraryError,
  getLastFolder,
  LibraryApiError,
  type LibraryFolder,
  type LibraryItem,
  listFolders,
  lookupLibraryItem,
  saveLibraryItem,
  setLastFolder,
} from "@/lib/self-library";
import { addTags } from "@/lib/tags";
import { getCatalogEntryUrl } from "@/lib/catalog";
import { Icon } from "../Icon";
import { Cover, EntryLogo, isTyping, resolveTargetTab } from "./save-parts";
import { SaveDone } from "./SaveDone";
import { TagEditor } from "./TagEditor";

type Phase =
  | { name: "loading" }
  | { name: "unsupported" }
  | { name: "ready" }
  | { name: "saving" }
  | { name: "error"; error: unknown }
  | { name: "offline" }
  | { name: "saved"; item: LibraryItem; undoing: boolean; undoError: string | null }
  | { name: "already"; item: LibraryItem; added: boolean };

type FolderState = { status: "loading" } | { status: "ready"; folders: LibraryFolder[] } | { status: "failed" };

interface SaveViewProps {
  /** `keepWords` is false in a private window: nothing typed there is kept. */
  onSuggest: (meta: PageMeta, keepWords: boolean) => void;
  onSignedOut: () => void;
}

export function SaveView({ onSuggest, onSignedOut }: SaveViewProps) {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [draft, setDraft] = useState<SaveDraft | null>(null);
  const [entry, setEntry] = useState<DirectoryMatch | null>(null);
  const [folders, setFolders] = useState<FolderState>({ status: "loading" });
  const [colour, setColour] = useState<string | null>(null);
  const [coverBroken, setCoverBroken] = useState(false);
  const [tagText, setTagText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [offlineTries, setOfflineTries] = useState(0);
  const titleRef = useRef<HTMLInputElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const editedRef = useRef(false);
  const keepWordsRef = useRef(true);

  const change = (patch: Partial<SaveDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const update = (patch: Partial<SaveDraft>) => {
    editedRef.current = true;
    change(patch);
  };

  // A click beside the popup closes it: what was typed must be there next time.
  useEffect(() => {
    if (meta && draft && editedRef.current && keepWordsRef.current) void keepDraft("save", meta.url, { draft, tagText });
  }, [meta, draft, tagText]);

  const load = useCallback(async () => {
    setPhase({ name: "loading" });
    let tab: TabLike | null = null;
    try {
      tab = await resolveTargetTab();
    } catch {}
    // Without a grant the tab has no address yet; the page itself tells it.
    if (!tab || (tab.url !== undefined && !isSavableUrl(tab.url))) {
      setPhase({ name: "unsupported" });
      return;
    }
    keepWordsRef.current = !tab.incognito;
    const pageMeta = await readTabMeta(tab);
    if (!isSavableUrl(pageMeta.url)) {
      setPhase({ name: "unsupported" });
      return;
    }
    setMeta(pageMeta);

    const [match, saved, lastFolder] = await Promise.all([
      findDirectoryEntry(pageMeta),
      // The address of a local page leaves the browser only when it is saved.
      isPublicPage(pageMeta.url) ? lookupLibraryItem(pageMeta.url).catch(() => null) : null,
      getLastFolder().catch(() => null),
    ]);
    setEntry(match);
    const next = draftFromMeta(pageMeta, match);
    next.folderId = lastFolder;
    const kept =
      saved || tab.incognito ? null : await getDraft("save", pageMeta.url, { draft: next, tagText: "" });
    const start = kept ? { ...kept.draft, cover: next.cover } : next;
    if (kept) {
      editedRef.current = true;
      setTagText(kept.tagText);
    }
    setDraft(start);

    if (saved) {
      setPhase({ name: "already", item: saved, added: false });
    } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase({ name: "offline" });
    } else {
      setPhase({ name: "ready" });
    }

    listFolders()
      .then((list) => {
        setFolders({ status: "ready", folders: list });
        // A remembered folder that is gone falls back to no folder.
        if (start.folderId && !list.some((f) => f._id === start.folderId)) change({ folderId: null });
      })
      .catch(() => {
        setFolders({ status: "failed" });
        change({ folderId: null });
      });

    sampleColour(pageMeta.cover ?? pageMeta.favicon).then((c) => {
      if (c) setColour(c);
      else if (pageMeta.cover && pageMeta.favicon) sampleColour(pageMeta.favicon).then(setColour);
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Focus follows the state: the title to start, the main action after. A
  // connection that drops or returns leaves it with the person who types.
  useEffect(() => {
    if ((phase.name === "ready" || phase.name === "offline") && isTyping()) return;
    if (phase.name === "ready") {
      if (notice) saveRef.current?.focus();
      else titleRef.current?.focus({ preventScroll: true });
    }
    if (phase.name === "saved" || phase.name === "already") primaryRef.current?.focus();
    if (phase.name === "error" || phase.name === "offline") retryRef.current?.focus();
  }, [phase.name, notice]);

  useEffect(() => {
    const online = () => setPhase((p) => (p.name === "offline" ? { name: "ready" } : p));
    const offline = () => setPhase((p) => (p.name === "ready" ? { name: "offline" } : p));
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);

  // Esc closes the popup (a field with typed tag text clears that first).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.tagName === "SELECT") return;
      event.preventDefault();
      window.close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function save() {
    if (!meta || !draft) return;
    if (phase.name === "saving") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase({ name: "offline" });
      return;
    }
    setNotice(null);
    setPhase({ name: "saving" });
    try {
      const tags = addTags(draft.tags, tagText);
      if (tagText) {
        setTagText("");
        update({ tags });
      }
      const { item, created, added } = await saveLibraryItem(
        buildSaveInput(meta, { ...draft, tags }, "popup", { entryId: entry?._id ?? null })
      );
      editedRef.current = false;
      void dropDraft("save", meta.url);
      // Folders that did not load say nothing about the one to use next time.
      if (folders.status === "ready") void setLastFolder(draft.folderId);
      setPhase(created ? { name: "saved", item, undoing: false, undoError: null } : { name: "already", item, added });
    } catch (error) {
      setPhase(
        error instanceof LibraryApiError && error.reason === "offline"
          ? { name: "offline" }
          : { name: "error", error }
      );
    }
  }

  async function undo() {
    if (phase.name !== "saved") return;
    const item = phase.item;
    setPhase({ ...phase, undoing: true, undoError: null });
    try {
      await deleteLibraryItem(item._id);
      setNotice("Removed from Saved. Nothing was kept.");
      setPhase({ name: "ready" });
    } catch {
      setPhase({ name: "saved", item, undoing: false, undoError: "Undo did not go through. It is still in Saved." });
    }
  }

  function retry() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      // Still offline: say so, and keep the edits.
      setOfflineTries((n) => n + 1);
      setPhase({ name: "offline" });
      return;
    }
    setOfflineTries(0);
    void save();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save();
  }

  function onFormKey(event: KeyboardEvent<HTMLFormElement>) {
    // Ctrl or Cmd + Enter saves from any field, the note included.
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void save();
    }
  }

  if (phase.name === "loading" || (!meta && phase.name !== "unsupported")) {
    return (
      <div className="save-view" aria-busy="true">
        <div className="save-scroll">
          <div className="sv-cover sv-skeleton" />
          <div className="sv-skel-line" style={{ width: "80%" }} />
          <div className="sv-skel-line" style={{ width: "60%" }} />
          <p className="sr-only" role="status">Reading this page</p>
        </div>
      </div>
    );
  }

  if (phase.name === "unsupported" || !meta || !draft) {
    return (
      <div className="save-view">
        <div className="sv-empty">
          <p className="sv-empty-title">Nothing to save on this page</p>
          <p className="sv-muted">
            Browser pages and extension stores can't be saved. Open a web page, then press Save.
          </p>
        </div>
      </div>
    );
  }

  const domain = domainOf(meta.url);
  const coverStyle = colour ? ({ "--page-colour": colour } as CSSProperties) : undefined;
  const entryUrl = entry ? getCatalogEntryUrl(entry.kind, entry.slug) : null;

  if (phase.name === "saved" || phase.name === "already") {
    const item = phase.item;
    const folderName =
      item.folder?.name ??
      (folders.status === "ready" ? folders.folders.find((f) => f._id === item.folderId)?.name : undefined) ??
      null;
    return (
      <SaveDone
        item={item}
        already={phase.name === "already"}
        added={phase.name === "already" && phase.added}
        draft={draft}
        meta={meta}
        entry={entry}
        domain={domain}
        folderName={folderName}
        style={coverStyle}
        primaryRef={primaryRef}
        undo={
          phase.name === "saved"
            ? { busy: phase.undoing, error: phase.undoError, run: () => void undo() }
            : undefined
        }
      />
    );
  }

  const saving = phase.name === "saving";
  const failure = phase.name === "error" ? describeLibraryError(phase.error) : null;
  const signedOut =
    phase.name === "error" && phase.error instanceof LibraryApiError && phase.error.reason === "unauthorized";
  const suggestions = suggestTags(meta, draft.tags);

  return (
    <form
      className="save-view"
      style={coverStyle}
      onSubmit={onSubmit}
      onKeyDown={onFormKey}
      aria-busy={saving}
      aria-label="Save this page"
    >
      <div className="save-scroll">
        <Cover
          cover={coverBroken ? null : draft.cover}
          favicon={meta.favicon}
          domain={domain}
          onBroken={() => setCoverBroken(true)}
        />

        {notice && (
          <p className="sv-notice" role="status">
            {notice}
          </p>
        )}

        {entry && (
          <div className="sv-entry">
            <EntryLogo key={entry.logo ?? meta.favicon ?? entry._id} src={entry.logo ?? meta.favicon} name={entry.name} />
            <div className="sv-entry-text">
              <p className="sv-entry-name">
                In the directory:{" "}
                {entryUrl ? (
                  <a href={entryUrl} target="_blank" rel="noreferrer">
                    {entry.name}
                  </a>
                ) : (
                  entry.name
                )}
              </p>
              <p className="sv-muted">Your save links to its directory page.</p>
            </div>
            <Icon name="link" size={15} />
          </div>
        )}
        {!entry && (
          <button type="button" className="sv-suggest-tool" onClick={() => onSuggest(meta, keepWordsRef.current)}>
            <Icon name="plus" size={14} />
            <span>
              Is this an AI tool, skill or MCP? <strong>Suggest it for Update Night</strong>
            </span>
          </button>
        )}

        <fieldset className="sv-fields" disabled={saving}>
          <label className="sv-field">
            <span className="sr-only">Title</span>
            <input
              ref={titleRef}
              className="sv-title-input"
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="Title"
              maxLength={300}
            />
          </label>
          <label className="sv-field">
            <span className="sr-only">Description</span>
            <textarea
              className="sv-desc-input"
              value={draft.description}
              onChange={(e) => update({ description: e.target.value })}
              placeholder="Add a description"
              rows={2}
              maxLength={600}
            />
          </label>

          <div className="sv-row">
            <label className="sv-chip sv-type">
              <span aria-hidden="true">{saveTypeLabel(draft.type)}</span>
              <select
                aria-label={`Type, detected as ${saveTypeLabel(draft.type)}`}
                value={draft.type}
                onChange={(e) => update({ type: e.target.value as SaveDraft["type"] })}
              >
                {SAVE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <Icon name="chevronDown" size={13} />
            </label>
            <span className="sv-domain sv-one-line">{domain}</span>
          </div>

          <TagEditor
            tags={draft.tags}
            text={tagText}
            suggestions={suggestions}
            onText={(text) => {
              editedRef.current = true;
              setTagText(text);
            }}
            onTags={(tags) => update({ tags })}
          />

          <label className="sv-field">
            <span className="sr-only">Note</span>
            <textarea
              className="sv-note-input"
              value={draft.note}
              onChange={(e) => update({ note: e.target.value })}
              placeholder="Add a note, only you see it"
              rows={2}
              maxLength={4000}
            />
          </label>

          <label className="sv-folder">
            <Icon name="folder" size={15} />
            <span className="sv-folder-label">Folder</span>
            <select
              value={draft.folderId ?? ""}
              onChange={(e) => update({ folderId: e.target.value || null })}
              disabled={folders.status === "loading"}
            >
              <option value="">{folders.status === "loading" ? "Loading folders" : "No folder"}</option>
              {folders.status === "ready" &&
                folders.folders.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name}
                  </option>
                ))}
            </select>
            <Icon name="chevronDown" size={13} />
          </label>
          {folders.status === "failed" && <p className="sv-hint">Your folders could not load. The save goes in no folder.</p>}
        </fieldset>
      </div>

      {(failure || phase.name === "offline") && (
        <div className={`sv-alert ${failure && !signedOut ? "is-error" : ""}`} role="alert">
          <Icon name={phase.name === "offline" ? "wifiOff" : "alert"} size={16} />
          <div className="sv-alert-text">
            <p className="sv-alert-title">
              {failure ? failure.title : offlineTries > 0 ? "Still offline" : "You are offline"}
            </p>
            <p>
              {failure
                ? failure.detail
                : "Nothing is saved until you are back online. Your edits stay here."}
            </p>
          </div>
          <button ref={retryRef} type="button" className="btn-secondary btn-small" onClick={signedOut ? onSignedOut : retry}>
            {!signedOut && <Icon name="retry" size={13} />}
            {signedOut ? "Sign in" : "Retry"}
          </button>
        </div>
      )}

      <div className="sv-footer">
        <span className="sv-private" title="Only you and your agents can read your saves">
          <Icon name="lock" size={14} />
          Private
        </span>
        <button
          ref={saveRef}
          type="submit"
          className="btn-primary sv-save"
          disabled={saving || phase.name === "offline"}
          aria-busy={saving}
        >
          {saving && <span className="btn-spinner" aria-hidden="true" />}
          {saving ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}
