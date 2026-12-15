import { useMemo, useState } from "react";
import {
  Clock,
  Database,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { ErrorBanner } from "../components/ErrorBanner";

export function ChatHistoryPage() {
  const {
    conversations,
    conversationsLoading,
    deletingConversationId,
    conversationsError,
    loadPersistedConversations,
    createNewConversation,
    deleteConversation,
    navigateTo,
    health,
  } = useApp();

  const [query, setQuery] = useState("");

  const filteredConversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (conv) =>
        conv.title.toLowerCase().includes(q) ||
        (conv.lastMessagePreview || "").toLowerCase().includes(q) ||
        conv.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, query]);

  const handleCreateNew = () => {
    createNewConversation("New Pest Inquiry");
    navigateTo("assistant");
  };

  const hasPersistedOrDraft = conversations.some((c) => !c.isDemo);
  const showInitialLoading = conversationsLoading && !hasPersistedOrDraft;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="relative w-full min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversation titles or message text..."
            className="min-h-[42px] w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-4 text-sm text-emerald-950 placeholder:text-emerald-900/45 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadPersistedConversations}
            disabled={conversationsLoading}
            className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl border border-emerald-900/15 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${conversationsLoading ? "animate-spin" : ""}`} />
            {conversationsLoading ? "Syncing..." : "Refresh"}
          </button>

          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Conversation
          </button>
        </div>
      </div>

      {conversationsError && (
        <ErrorBanner
          title="Database History Sync Error"
          message={conversationsError}
          onRetry={loadPersistedConversations}
        />
      )}

      {/* Storage Status Banner */}
      <div className="flex items-center justify-between gap-2 text-xs text-emerald-900/70 dark:text-emerald-200/70 px-1">
        <div className="flex items-center gap-2">
          <Database className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            {health?.supabase?.client_initialized
              ? "Cloud conversation history active. Uploaded crop photos are never stored permanently."
              : "Using temporary local conversation history on this device."}
          </span>
        </div>
        {conversationsLoading && hasPersistedOrDraft && (
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            <Loader2 className="h-3 w-3 animate-spin" />
            Syncing...
          </span>
        )}
      </div>

      {/* Conversation List / Loading / Empty States */}
      {showInitialLoading ? (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-900/10 bg-white p-10 text-center shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600 dark:text-emerald-400" />
          <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
            Loading persisted conversation history...
          </p>
          <p className="text-xs text-emerald-900/65 dark:text-emerald-200/65">
            Synchronizing your saved chats from the backend database.
          </p>
        </div>
      ) : filteredConversations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-900/20 bg-white p-10 text-center dark:border-emerald-500/25 dark:bg-[#101c16]">
          {query.trim() ? (
            <>
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                No conversations match your search
              </p>
              <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
                Start a new conversation or clear your search filter.
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 rounded-xl border border-emerald-900/15 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                Clear Search
              </button>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                No saved conversations yet
              </p>
              <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
                Start a new pest inquiry with the AI Assistant to build your persistent chat
                history.
              </p>
              <button
                type="button"
                onClick={handleCreateNew}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Start New Chat
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredConversations.map((conv) => {
            const lastMsg = conv.messages[conv.messages.length - 1];
            const previewText =
              lastMsg?.content ||
              conv.lastMessagePreview ||
              "Empty conversation — ready for your first question.";
            const msgCount =
              conv.messages.length > 0 ? conv.messages.length : conv.messageCount || 0;
            const isDeleting = deletingConversationId === conv.id;

            return (
              <div
                key={conv.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm transition hover:border-emerald-600/30 dark:border-emerald-500/15 dark:bg-[#101c16] sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <MessageSquare className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <h3 className="truncate text-sm font-bold text-emerald-950 dark:text-emerald-50">
                      {conv.title}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        conv.isDemo
                          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : conv.isPersisted
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          : "bg-stone-500/15 text-stone-700 dark:text-stone-300"
                      }`}
                    >
                      {conv.isDemo ? "Sample Demo" : conv.isPersisted ? "Saved" : "Draft"}
                    </span>
                  </div>

                  <p className="line-clamp-1 text-xs text-emerald-900/70 dark:text-emerald-200/70">
                    {previewText}
                  </p>

                  <div className="flex items-center gap-3 text-[11px] text-emerald-900/55 dark:text-emerald-200/55">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(conv.updatedAt).toLocaleString()}
                    </span>
                    <span>•</span>
                    <span>{msgCount} messages</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => navigateTo("assistant", { conversationId: conv.id })}
                    className="min-h-[40px] flex-1 sm:flex-none rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600 cursor-pointer"
                  >
                    Open Chat
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => deleteConversation(conv.id)}
                    aria-label={`Delete ${conv.title}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-rose-500/20 p-2 text-rose-700 transition hover:bg-rose-50 disabled:opacity-60 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
