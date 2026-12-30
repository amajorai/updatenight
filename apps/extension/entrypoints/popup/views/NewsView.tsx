import { useCallback, useEffect, useState } from "react";
import { activates } from "@/lib/activate-key";
import { getNews } from "@/lib/api";
import { timeAgo } from "@/lib/time-ago";
import type { NewsItem } from "@/lib/types";
import { LoadError } from "./LoadError";

export function NewsView() {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setItems((await getNews(7)).items);
    } catch {
      setItems([]);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  if (loading) {
    return (
      <div className="loading-row">
        <div className="spinner" />
      </div>
    );
  }

  if (error) {
    return <LoadError message="News failed to load. Try again." onRetry={() => void loadNews()} />;
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📰</div>
        <div>No news available</div>
      </div>
    );
  }

  return (
    <div className="news-list">
      {items.map((item) => (
        <div
          key={item._id}
          className="news-card"
          onClick={() => browser.tabs.create({ url: item.sourceUrl })}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => activates(e) && browser.tabs.create({ url: item.sourceUrl })}
        >
          <div className="news-title">{item.title}</div>
          <div className="news-meta">
            <span>{item.sourceName}</span>
            <span>·</span>
            <span>{timeAgo(item.postedAt)}</span>
            {item.category && (
              <>
                <span>·</span>
                <span className="cat-badge">{item.category}</span>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
