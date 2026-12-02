import { useEffect, useRef, useState } from "react";
import { chatWithCatalog } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";

export function ChatView() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Hi! Ask me anything about the AI tools, skills, and MCPs in the Update Night catalog.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send() {
    const q = input.trim();
    if (!q || loading) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: q }]);
    setLoading(true);
    try {
      const res = await chatWithCatalog(q);
      setMessages((m) => [
        ...m,
        { role: "assistant", content: res.answer ?? "No response." },
      ]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: (err as Error).message.includes("quota")
            ? "Chat quota reached. Upgrade to Pro for more."
            : "Something went wrong. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      // Enter that confirms an IME candidate must not send a half-typed message.
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      send();
    }
  }

  return (
    <div className="chat-container">
      <div className="chat-messages">
        {messages.map((msg, i) => (
          <div key={i} className={`chat-msg ${msg.role}`}>
            {msg.content}
          </div>
        ))}
        {loading && (
          <div className="chat-msg assistant">
            <div className="spinner" style={{ width: 14, height: 14, borderWidth: 1.5 }} />
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      <div className="chat-input-row">
        <textarea
          className="chat-input"
          placeholder="Ask about tools, frameworks, MCPs…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKey}
          rows={1}
        />
        <button
          type="button"
          className="send-btn"
          onClick={send}
          disabled={loading || !input.trim()}
          title="Send"
        >
          ↑
        </button>
      </div>
    </div>
  );
}
