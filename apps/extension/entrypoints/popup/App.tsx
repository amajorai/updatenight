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
  { id: "library", label: "Library" },
];

export default function App() {
  const auth = useAuth();
  const [tab, setTab] = useState<ViewTab>("save");
  const [suggesting, setSuggesting] = useState<PageMeta | null>(null);

  if (auth.loading) {
    return (
      <div className="popup centered">
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  }

  if (!auth.user) {
    return <AuthView error={auth.error} onCancel={auth.cancel} onLogin={auth.login} />;
  }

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
            <SuggestView meta={suggesting} onBack={() => setSuggesting(null)} />
          ) : (
            <SaveView onSuggest={setSuggesting} />
          ))}
        {tab === "search" && <SearchView />}
        {tab === "news" && <NewsView />}
        {tab === "library" && <LibraryView />}
      </div>
    </div>
  );
}
