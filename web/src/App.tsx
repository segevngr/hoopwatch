import { FormEvent, useEffect, useRef, useState } from "react";
import { GamesTable } from "./GamesTable";
import type { Message } from "./types";

const USER_ID_KEY = "hoopwatch_userId";

function getOrCreateUserId(): string {
  let id = localStorage.getItem(USER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(USER_ID_KEY, id);
  }
  return id;
}

export default function App() {
  const [userId] = useState(getOrCreateUserId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/history?userId=${encodeURIComponent(userId)}`);
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `Failed to load history (${res.status})`);
        }
        const data = await res.json();
        if (!cancelled) {
          setMessages(data.messages ?? []);
          setHistoryLoaded(true);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load history");
          setHistoryLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    setInput("");
    setError(null);
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, message: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      const assistant: Message = {
        role: "assistant",
        content: data.reply ?? "",
      };
      if (Array.isArray(data.games) && data.games.length > 0) {
        assistant.games = data.games;
      }
      setMessages((prev) => [...prev, assistant]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <h1 className="brand">
        Hoop<span>Watch</span>
      </h1>
      <p className="tagline">Ask about upcoming NBA games.</p>

      <div className="chat" role="log" aria-live="polite">
        {historyLoaded && messages.length === 0 && !loading && (
          <p className="empty">
            Try: “What games are on tonight?” or “List all upcoming games.”
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="msg-text">{m.content}</div>
            {m.role === "assistant" && m.games && <GamesTable games={m.games} />}
          </div>
        ))}
        {loading && <div className="msg loading">Thinking…</div>}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <form className="composer" onSubmit={onSubmit}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about games…"
          disabled={loading}
          aria-label="Message"
          autoFocus
        />
        <button type="submit" disabled={loading || !input.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}