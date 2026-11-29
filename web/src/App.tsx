import { FormEvent, useEffect, useRef, useState } from "react";
import { GamesTable } from "./GamesTable";
import type { Message } from "./types";

const USER_ID_KEY = "hoopwatch_userId";

/** Shown locally when history is empty — not persisted to the server. */
const INTRO_MESSAGE: Message = {
  role: "assistant",
  content:
    "Hey! I'm HoopWatch — your NBA schedule buddy.\n\n" +
    "Here's what I can do:\n" +
    "• Follow or unfollow teams (try “Follow the Lakers”)\n" +
    "• Digests for your teams — this week or tonight\n" +
    "• Upcoming schedule (next tip-offs)\n" +
    "• Head-to-head games between teams you follow\n\n" +
    "Just ask in plain English whenever you're ready.",
};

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
  const chatRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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
          const loaded: Message[] = data.messages ?? [];
          setMessages(loaded.length > 0 ? loaded : [INTRO_MESSAGE]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load history");
          setMessages([INTRO_MESSAGE]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    const chat = chatRef.current;
    if (!chat) return;
    chat.scrollTo({ top: chat.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (!loading) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [loading]);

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
        body: JSON.stringify({ userId, message: text, channel: "web" }),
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
      <p className="tagline">
        All your teams. Every matchup. One place.
      </p>

      <div className="chat" ref={chatRef} role="log" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="msg-text">{m.content}</div>
            {m.role === "assistant" && m.games && <GamesTable games={m.games} />}
          </div>
        ))}
        {loading && <div className="msg loading">Thinking…</div>}
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <form className="composer" onSubmit={onSubmit}>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Schedule, follows, digests…"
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