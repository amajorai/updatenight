import { useState } from "react";
import "./style.css";
import type { PageMeta } from "@/lib/page-meta";
import type { ViewTab } from "@/lib/types";
import { useAuth } from "@/lib/use-auth";
import { Icon } from "./Icon";
import { AuthView } from "./views/AuthView";
import { LibraryView } from "./views/LibraryView";
import { NewsView } from "./views/NewsView";
import { SaveView } from "./views/SaveView";
import { SearchView } from "./views/SearchView";
import { SuggestView } from "./views/SuggestView";

const TABS: { id: ViewTab; label: string }[] = [
  { id: "save", label: "Save" },
  { id: "search", label: "Search" },
  { id: "news", label: "News" },
  { id: "library", label: "Saved" },
];

export default function App() {
  const auth = useAuth();
  const [tab, setTab] = useState<ViewTab>("save");
  const [suggesting, setSuggesting] = useState<{ meta: PageMeta; keepWords: boolean } | null>(null);

  if (auth.loading) {
    return (
      <div className="popup centered">
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  }

  if (!auth.user) {
    return <AuthView error={auth.error} waiting={auth.waiting} onCancel={auth.cancel} onLogin={auth.login} />;
  }

  // The server no longer takes the sign-in: show the way to sign in again.
  const onSignedOut = () => void auth.signInAgain();

  return (
    <div className="popup">
      <header className="popup-header">
        <div className="popup-brand">
          <img className="brand-logo" src="/logo.svg" alt="" width={16} height={16} />
          <span className="brand-name">Update Night</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void browser.runtime.openOptionsPage()}
            aria-label="Settings"
            title="Settings"
          >
            <Icon name="settings" size={16} />
          </button>
        </div>
        <nav className="tab-bar" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab-btn ${tab === t.id ? "active" : ""}`}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => {
                setTab(t.id);
                setSuggesting(null);
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <div className={`popup-body ${tab === "save" || tab === "library" ? "is-save" : ""}`}>
        {tab === "save" &&
          (suggesting ? (
            <SuggestView
              meta={suggesting.meta}
              keepWords={suggesting.keepWords}
              onBack={() => setSuggesting(null)}
              onSignedOut={onSignedOut}
            />
          ) : (
            <SaveView onSuggest={(meta, keepWords) => setSuggesting({ meta, keepWords })} onSignedOut={onSignedOut} />
          ))}
        {tab === "search" && <SearchView onSignedOut={onSignedOut} />}
        {tab === "news" && <NewsView />}
        {tab === "library" && <LibraryView onSignedOut={onSignedOut} />}
      </div>
    </div>
  );
}
