import { useState, useMemo, useEffect } from "react";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { Card, Badge, Tabs, initialsColor, GhostButton } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";

type UnifiedItem = {
  id: string;
  title: string;
  body: string;
  tag: string;
  tone: "green" | "amber" | "blue" | "gray" | "red";
  initials: string;
  pinned: boolean;
  date: string;
  is_read?: boolean;
};

type RawAnnouncement = {
  id?: string;
  title?: string;
  body?: string;
  description?: string;
  tag?: string;
  category?: string;
  pinned?: boolean;
  isPinned?: boolean;
  date?: string;
  publishedAt?: string;
  createdAt?: string;
};

type RawNotification = {
  id?: string;
  title?: string;
  description?: string;
  body?: string;
  type?: string;
  category?: string;
  is_read?: boolean;
  created_at?: string;
  pinned?: boolean;
};

const formatDate = (val?: string) => {
  if (!val) return "Recent";
  const d = new Date(val);
  return Number.isNaN(d.getTime())
    ? val
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const toneFromCategory = (
  cat?: string,
): "green" | "amber" | "blue" | "gray" | "red" => {
  if (cat === "System") return "amber";
  if (cat === "AI / ML") return "blue";
  if (cat === "Urgent") return "red";
  if (cat === "General") return "gray";
  return "green";
};

const STORAGE_KEY = "aris_app_read_notifications";
const UNREAD_STORAGE_KEY = "aris_app_unread_overrides";

const loadSet = (key: string): Set<string> => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? new Set(JSON.parse(stored)) : new Set();
  } catch {
    return new Set();
  }
};

const persistSet = (key: string, set: Set<string>) => {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch (e) {
    console.warn("Failed to persist read state:", e);
  }
};

export default function ProfAnnouncements() {
  const [tab, setTab] = useState("All");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const {
    data: rawPosts,
    loading: loadingPosts,
    error: errorPosts,
  } = useResource<RawAnnouncement[]>("/announcements", []);
  const {
    data: rawNotifs,
    loading: loadingNotifs,
    error: errorNotifs,
  } = useResource<RawNotification[]>("/notifications", []);

  // Persistent read state in app
  const [readIds, setReadIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_KEY),
  );
  // Local overrides for items the user explicitly marked unread (beats server is_read)
  const [unreadIds, setUnreadIds] = useState<Set<string>>(() =>
    loadSet(UNREAD_STORAGE_KEY),
  );

  const isItemRead = (p: UnifiedItem) =>
    !unreadIds.has(p.id) && (readIds.has(p.id) || Boolean(p.is_read));

  // Close dropdown on outside click / Escape
  useEffect(() => {
    if (!openMenuId) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-read-menu]")) setOpenMenuId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);

  const markAsRead = async (id: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      persistSet(STORAGE_KEY, next);
      return next;
    });
    setUnreadIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      persistSet(UNREAD_STORAGE_KEY, next);
      return next;
    });

    try {
      await saveResource(`/notifications/${id}/read`, undefined, "PATCH");
    } catch (e) {
      console.warn("Failed to mark notification as read:", e);
    }
  };

  const markAsUnread = async (id: string) => {
    setOpenMenuId(null);
    setReadIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      persistSet(STORAGE_KEY, next);
      return next;
    });
    setUnreadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      persistSet(UNREAD_STORAGE_KEY, next);
      return next;
    });

    // Best-effort server sync (adjust endpoint if your backend differs)
    try {
      await saveResource(`/notifications/${id}/unread`, undefined, "PATCH");
    } catch (e) {
      console.warn("Failed to mark notification as unread:", e);
    }
  };

  const markAllAsRead = async () => {
    const allIds = unifiedItems.map((p) => p.id);
    const nextRead = new Set(allIds);
    setReadIds(nextRead);
    persistSet(STORAGE_KEY, nextRead);
    const emptyUnread = new Set<string>();
    setUnreadIds(emptyUnread);
    persistSet(UNREAD_STORAGE_KEY, emptyUnread);
    try {
      await saveResource("/notifications/read-all", undefined, "PATCH");
    } catch (e) {
      console.warn("Failed to mark all notifications as read:", e);
    }
  };

  // Unify announcements and notifications into a single deduplicated feed
  const unifiedItems = useMemo<UnifiedItem[]>(() => {
    const list: UnifiedItem[] = [];
    const seen = new Set<string>();

    const safePosts = Array.isArray(rawPosts) ? rawPosts : [];
    const safeNotifs = Array.isArray(rawNotifs) ? rawNotifs : [];

    // Add announcements
    for (const p of safePosts) {
      const title = p.title || "Announcement";
      const key = (p.id || title).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const tag = p.tag || p.category || "General";
      list.push({
        id: p.id || key,
        title,
        body: p.body || p.description || "",
        tag,
        tone: toneFromCategory(tag),
        initials: title.slice(0, 2).toUpperCase(),
        pinned: Boolean(p.pinned ?? p.isPinned),
        date: formatDate(p.date || p.publishedAt || p.createdAt),
      });
    }

    // Merge notifications into the same list
    for (const n of safeNotifs) {
      const title = n.title || "Notification";
      const key = (n.id || title).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const tag =
        n.category ||
        (n.type ? n.type.replace(/_/g, " ").toUpperCase() : "General");
      list.push({
        id: n.id || key,
        title,
        body: n.body || n.description || "",
        tag,
        tone: toneFromCategory(tag),
        initials: title.slice(0, 2).toUpperCase(),
        pinned: Boolean(n.pinned),
        date: formatDate(n.created_at),
        is_read: n.is_read,
      });
    }

    return list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  }, [rawPosts, rawNotifs]);

  const unreadCount = useMemo(() => {
    return unifiedItems.filter((p) => !isItemRead(p)).length;
  }, [unifiedItems, readIds, unreadIds]);

  const tabs = [
    "All",
    `Unread (${unreadCount})`,
    "AR / DTR",
    "System",
    "AI / ML",
    "General",
  ];

  const visible = unifiedItems.filter((p) => {
    const isRead = isItemRead(p);
    if (tab.startsWith("Unread")) return !isRead;
    if (tab === "All") return true;
    return p.tag.toLowerCase().includes(tab.toLowerCase());
  });

  const loading = loadingPosts || loadingNotifs;
  const error = errorPosts || errorNotifs;

  return (
    <div className="pb-2">
      <section
        className="relative mb-4 overflow-hidden rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage: [
            "radial-gradient(circle at 88% 0%, rgba(58,125,78,0.40), transparent 46%)",
            "radial-gradient(circle at 0% 115%, rgba(58,125,78,0.20), transparent 42%)",
          ].join(", "),
        }}
      >
        <div className="relative grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: "#4a9d62" }}
            >
              Your updates
            </p>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              Notifications
            </h1>
            <p
              className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              View your system reminders and notifications.
            </p>
          </div>
          {unreadCount > 0 ? (
            <GhostButton
              className="announcement-read-toggle"
              onClick={markAllAsRead}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-4 h-4 text-[#3a7d4e]"
              >
                <path d="M18 6L7 17l-5-5" />
                <path d="M22 10l-7.5 7.5-1.5-1.5" />
              </svg>
              Mark all as read
            </GhostButton>
          ) : (
            <span
              className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12.5px] font-medium"
              style={{
                color: "#c8d6cb",
                background: "rgba(255,255,255,0.05)",
                borderColor: "rgba(255,255,255,0.12)",
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5 text-[#4a9d62]"
              >
                <path d="M20 6L9 17l-5-5" />
              </svg>
              All caught up
            </span>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div>
          <Card className="announcement-filter-card mb-4 p-3">
            <div className="overflow-x-auto">
              <div className="announcement-filter-tabs">
                <Tabs tabs={tabs} value={tab} onChange={setTab} />
              </div>
            </div>
          </Card>
          {error && <p className="mb-3 text-[12px] text-red-600">{error}</p>}
          {loading && (
            <p className="mb-3 text-[12px]" style={{ color: "#8fa394" }}>
              Loading notifications...
            </p>
          )}
          <div className="space-y-3">
            {!loading && visible.length === 0 && (
              <Card className="text-center py-8">
                <p className="text-[13px]" style={{ color: "#8fa394" }}>
                  No notifications found.
                </p>
              </Card>
            )}
            {visible.map((p) => {
              const isRead = isItemRead(p);
              const menuOpen = openMenuId === p.id;

              return (
                <Card
                  key={p.id}
                  onClick={() => !isRead && markAsRead(p.id)}
                  className={`announcement-card flex gap-4 cursor-pointer border ${
                    isRead
                      ? "bg-white/80 border-[#edf2ee]"
                      : "bg-white border-[#c8e6d0] shadow-sm"
                  }`}
                >
                  <div
                    className="announcement-avatar w-10 h-10 rounded-2xl flex items-center justify-center text-white text-[12px] font-semibold flex-shrink-0"
                    style={{
                      background: initialsColor(p.title.length),
                      opacity: isRead ? 0.7 : 1,
                    }}
                  >
                    {p.initials}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <p
                          className={`announcement-title text-[15px] truncate ${isRead ? "font-medium text-[#405145]" : "font-semibold text-[#111c14]"}`}
                        >
                          {p.title}
                        </p>
                        {p.pinned && (
                          <svg
                            viewBox="0 0 24 24"
                            fill={BRAND}
                            stroke="none"
                            className="w-3.5 h-3.5 flex-shrink-0"
                          >
                            <path d="M9 4v6l-2 4h10l-2-4V4M12 18v4M8 4h8" />
                          </svg>
                        )}
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#3a7d4e] flex-shrink-0"
                            title="Unread"
                          />
                        )}
                      </div>

                      <div className="flex flex-shrink-0 items-center gap-1.5">
                        {/* Read status button: disabled once read */}
                        <button
                          type="button"
                          disabled={isRead}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isRead) markAsRead(p.id);
                          }}
                          title={isRead ? "Read" : "Mark as read"}
                          aria-label={isRead ? "Read" : "Mark as read"}
                          className={`announcement-read-toggle flex flex-shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                            isRead
                              ? "bg-[#eaf4ee] text-[#2f7043] opacity-70 cursor-not-allowed"
                              : "bg-[#3a7d4e] text-white hover:bg-[#2f7043]"
                          }`}
                          style={{
                            borderColor: isRead ? "#b9d8c1" : "#3a7d4e",
                          }}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          >
                            <path d="m5 12 4 4L19 6" />
                          </svg>
                          <span>{isRead ? "Read" : "Mark as read"}</span>
                        </button>

                        {/* Dropdown: only when read */}
                        {isRead && (
                          <div className="relative" data-read-menu>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(menuOpen ? null : p.id);
                              }}
                              title="More options"
                              aria-label="More options"
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#b9d8c1] bg-white text-[#2f7043] transition-colors hover:bg-[#eaf4ee]"
                            >
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="h-4 w-4"
                                aria-hidden="true"
                              >
                                <circle cx="12" cy="5" r="1.8" />
                                <circle cx="12" cy="12" r="1.8" />
                                <circle cx="12" cy="19" r="1.8" />
                              </svg>
                            </button>
                            {menuOpen && (
                              <div
                                role="menu"
                                className="absolute right-0 top-full z-20 mt-1 min-w-[150px] overflow-hidden rounded-xl border border-[#dbe7de] bg-white py-1 shadow-lg"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    markAsUnread(p.id);
                                  }}
                                  className="block w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#3d4a41] hover:bg-[#f2f7f3]"
                                >
                                  Mark as unread
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <p
                      className={`text-[13px] leading-relaxed line-clamp-2 ${isRead ? "text-[#7a8c7e]" : "text-[#5a6b5e]"}`}
                    >
                      {p.body}
                    </p>

                    <div className="flex items-center gap-3 mt-3 pt-2 border-t border-[#f4f6f5]">
                      <Badge tone={p.tone}>{p.tag}</Badge>
                      <span className="announcement-status">
                        <Badge tone={isRead ? "gray" : "green"} dot={!isRead}>
                          {isRead ? "Read" : "Unread"}
                        </Badge>
                      </span>
                      <span
                        className="text-[12px] ml-auto"
                        style={{ color: "#8fa394" }}
                      >
                        {p.date}
                      </span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>

        <Card className="announcement-pinned-card">
          <p
            className="text-[13px] font-semibold mb-3"
            style={{ color: "#111c14" }}
          >
            Pinned Notices
          </p>
          <div className="space-y-3">
            {unifiedItems.filter((p) => p.pinned).length === 0 && (
              <p className="text-[12px]" style={{ color: "#8fa394" }}>
                No pinned notices.
              </p>
            )}
            {unifiedItems
              .filter((p) => p.pinned)
              .map((p) => (
                <div
                  key={p.id}
                  className="announcement-pinned-item flex items-start gap-2"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0"
                    style={{ background: BRAND }}
                  />
                  <div>
                    <p
                      className="text-[12.5px] leading-snug font-medium"
                      style={{ color: "#3d4a41" }}
                    >
                      {p.title}
                    </p>
                    <p
                      className="text-[11px] mt-0.5"
                      style={{ color: "#8fa394" }}
                    >
                      {p.tag} • {p.date}
                    </p>
                  </div>
                </div>
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
