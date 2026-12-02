import { useEffect, useState, useCallback } from "react";
import { getToken } from "@/lib/storage";
import { searchEntries, getNews } from "@/lib/api";
import { getCatalogEntryUrl } from "@/lib/catalog";
import type { Entry, NewsItem } from "@/lib/types";

const WEB_BASE = "https://updatenight.com";

export default function NewTabApp() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Entry[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    getToken().then((t) => setAuthed(!!t));
    getNews(3).then((r) => setNews(r.items.slice(0, 5))).catch(() => {});
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const doSearch = useCallback(async (query: string) => {
    if (!query.trim()) { setResults([]); return; }
    setLoading(true);
    try {
      const res = await searchEntries(query);
      setResults((res.items ?? []) as Entry[]);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  function handleKey(e: React.KeyboardEvent<HTMLInputElement>) {
    // Enter that confirms a Chinese/Japanese/Korean IME candidate must not search.
    if (e.key === "Enter" && !(e.nativeEvent.isComposing || e.keyCode === 229)) {
      if (results.length === 0) {
        window.location.href = `${WEB_BASE}/search?q=${encodeURIComponent(q)}`;
      } else {
        doSearch(q);
      }
    }
  }

  const hours = time.getHours();
  const greeting = hours < 12 ? "Good morning" : hours < 17 ? "Good afternoon" : "Good evening";

  return (
    <div style={styles.page}>
      <div style={styles.center}>
        <div style={styles.timeDisplay}>
          {time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </div>
        <div style={styles.greeting}>{greeting}</div>
        <div style={styles.logo}>Update Night</div>
        <div style={styles.searchBox}>
          <input
            style={styles.input}
            type="text"
            placeholder="Search tools, skills, MCPs…"
            value={q}
            onChange={(e) => { setQ(e.target.value); if (e.target.value.length > 2) doSearch(e.target.value); }}
            onKeyDown={handleKey}
            autoFocus
          />
          <button
            type="button"
            style={styles.searchBtn}
            onClick={() => window.location.href = `${WEB_BASE}/search?q=${encodeURIComponent(q)}`}
          >
            →
          </button>
        </div>

        {loading && <div style={styles.spinner} />}

        {results.length > 0 && (
          <div style={styles.resultList}>
            {results.slice(0, 6).map((e) => {
              const url = getCatalogEntryUrl(e.kind, e.slug);
              if (!url) return null;

              return (
                <a
                  key={e._id}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={styles.resultItem}
                >
                  <span style={styles.kindDot}>
                    {e.kind === "tool" ? "🔧" : e.kind === "skill" ? "⚡" : "🔌"}
                  </span>
                  <span style={styles.resultName}>{e.name}</span>
                  <span style={styles.resultTagline}>{e.tagline}</span>
                </a>
              );
            })}
          </div>
        )}

        {!authed && (
          <div style={styles.notice}>
            <a href={`${WEB_BASE}/login`} target="_blank" rel="noopener noreferrer" style={{ color: "#a78bfa" }}>
              Sign in
            </a>{" "}
            to unlock semantic search and AI chat
          </div>
        )}
      </div>

      {news.length > 0 && (
        <div style={styles.newsSidebar}>
          <div style={styles.newsHeading}>Latest AI News</div>
          {news.map((item) => (
            <a
              key={item._id}
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={styles.newsItem}
            >
              <div style={styles.newsTitle}>{item.title}</div>
              <div style={styles.newsMeta}>{item.sourceName}</div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#0a0a0a",
    color: "#fff",
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "40px",
    position: "relative",
  },
  center: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "16px",
    maxWidth: "600px",
    width: "100%",
  },
  timeDisplay: {
    fontSize: "64px",
    fontWeight: "200",
    letterSpacing: "-0.02em",
    color: "#fff",
    lineHeight: 1,
  },
  greeting: {
    fontSize: "16px",
    color: "#a1a1aa",
    marginTop: "-8px",
  },
  logo: {
    fontSize: "13px",
    fontWeight: "700",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: "#7c3aed",
    marginTop: "8px",
  },
  searchBox: {
    display: "flex",
    width: "100%",
    maxWidth: "520px",
    gap: "8px",
    marginTop: "8px",
  },
  input: {
    flex: 1,
    background: "#111",
    border: "1px solid #2a2a2a",
    color: "#fff",
    fontSize: "15px",
    padding: "12px 16px",
    borderRadius: "10px",
    outline: "none",
    transition: "border-color 0.15s",
  },
  searchBtn: {
    background: "#7c3aed",
    border: "none",
    color: "#fff",
    fontSize: "18px",
    width: "46px",
    height: "46px",
    borderRadius: "10px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  spinner: {
    width: "20px",
    height: "20px",
    border: "2px solid #2a2a2a",
    borderTopColor: "#7c3aed",
    borderRadius: "50%",
    animation: "spin 0.6s linear infinite",
  },
  resultList: {
    width: "100%",
    maxWidth: "520px",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    background: "#111",
    border: "1px solid #2a2a2a",
    borderRadius: "10px",
    overflow: "hidden",
  },
  resultItem: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "10px 14px",
    textDecoration: "none",
    color: "#fff",
    borderBottom: "1px solid #1a1a1a",
    transition: "background 0.1s",
  },
  kindDot: {
    fontSize: "14px",
    flexShrink: 0,
  },
  resultName: {
    fontSize: "13px",
    fontWeight: "600",
    flexShrink: 0,
  },
  resultTagline: {
    fontSize: "12px",
    color: "#71717a",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  notice: {
    fontSize: "12px",
    color: "#52525b",
  },
  newsSidebar: {
    position: "fixed",
    right: "32px",
    top: "50%",
    transform: "translateY(-50%)",
    width: "260px",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  newsHeading: {
    fontSize: "10px",
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "#52525b",
    marginBottom: "4px",
  },
  newsItem: {
    display: "block",
    textDecoration: "none",
    padding: "8px 10px",
    borderRadius: "6px",
    background: "#111",
    border: "1px solid #1a1a1a",
    transition: "border-color 0.1s",
  },
  newsTitle: {
    fontSize: "11px",
    fontWeight: "500",
    color: "#d4d4d8",
    lineHeight: 1.4,
    marginBottom: "3px",
  },
  newsMeta: {
    fontSize: "10px",
    color: "#52525b",
  },
};
