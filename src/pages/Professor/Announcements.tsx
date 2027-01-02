import { useState, useMemo, useEffect } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Megaphone,
  MoreVertical,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { GhostButton } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";
import {
  loadSystemNotificationLogs,
  SYSTEM_NOTIF_LOG_EVENT,
  SYSTEM_NOTIF_LOG_STORAGE_KEY,
  type NotificationCategory,
  type SystemNotificationLogEntry,
} from "@/services/windowsNotifications";

type UnifiedItem = {
  id: string;
  title: string;
  body: string;
  tag: string;
  source: "system" | "inapp";
  initials: string;
  pinned: boolean;
  date: string;
  createdAtMs: number;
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

type TabId = "all" | "unread" | "inapp" | "system";

const STORAGE_KEY = "aris_app_read_notifications";
const UNREAD_STORAGE_KEY = "aris_app_unread_overrides";
const PINNED_STORAGE_KEY = "aris_app_pinned_overrides";

const formatRelativeDate = (val?: string): string => {
  if (!val) return "Recent";
  const d = new Date(val);
  const ms = d.getTime();
  if (Number.isNaN(ms)) return val;

  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec >= 0 && diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffSec >= 0 && diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffSec >= 0 && diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffSec >= 0 && diffDay < 7) return `${diffDay}d ago`;

  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const toTimestampMs = (val?: string): number => {
  if (!val) return 0;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

const tagFromSystemCategory = (cat?: NotificationCategory): string => {
  switch (cat) {
    case "tickets":
      return "Tickets";
    case "submissions":
      return "AR / DTR";
    case "meetHardware":
      return "Meet & Hardware";
    case "updatesExports":
      return "Updates & Exports";
    default:
      return "System";
  }
};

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

const loadPinOverrides = (): Record<string, boolean> => {
  try {
    const stored = localStorage.getItem(PINNED_STORAGE_KEY);
    if (!stored) return {};
    const parsed = JSON.parse(stored);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
};

const persistPinOverrides = (overrides: Record<string, boolean>) => {
  try {
    localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(overrides));
  } catch (e) {
    console.warn("Failed to persist pin state:", e);
  }
};

function NotificationCard({
  item,
  isRead,
  menuOpen,
  onToggleMenu,
  onMarkRead,
  onMarkUnread,
  onTogglePin,
}: {
  item: UnifiedItem;
  isRead: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  onTogglePin: () => void;
}) {
  const isSystem = item.source === "system";
  const showCategoryChip = !(isSystem && item.tag === "System");

  return (
    <div
      onClick={() => !isRead && onMarkRead()}
      className={`announcement-card group relative flex items-start gap-3.5 rounded-2xl border px-4 py-3.5 cursor-pointer transition-all ${
        isRead
          ? "border-[#e7ece8] bg-white hover:border-[#d5e0d8]"
          : "border-[#c7e2cf] bg-[#fbfefc] shadow-2xs hover:border-[#b3d8bf]"
      }`}
    >
      {/* Left Icon */}
      <div
        className={`announcement-avatar mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          isSystem
            ? "bg-amber-50 text-amber-600"
            : "bg-[#ebf5ee] text-[#2f7043]"
        }`}
      >
        {isSystem ? (
          <Bell className="h-4.5 w-4.5" />
        ) : (
          <Megaphone className="h-4.5 w-4.5" />
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="announcement-title text-[14px] leading-snug text-[#111c14]">
              <span className={isRead ? "font-medium" : "font-semibold"}>
                {item.title}
              </span>
              {!isRead && (
                <span
                  className="ml-2 inline-block h-2 w-2 rounded-full bg-[#3a7d4e] align-middle"
                  title="Unread"
                />
              )}
            </p>
            {item.body && (
              <p className="mt-0.5 text-[13px] leading-relaxed text-[#526356] line-clamp-2">
                {item.body}
              </p>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin();
              }}
              title={item.pinned ? "Unpin notice" : "Pin notice"}
              aria-label={item.pinned ? "Unpin notice" : "Pin notice"}
              className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                item.pinned
                  ? "border-[#b9d8c1] bg-[#eaf4ee] text-[#2f7043] hover:bg-[#dceee2]"
                  : "border-transparent text-[#8fa394] opacity-70 hover:border-[#e2e8e4] hover:bg-[#f4f7f5] hover:text-[#3d4a41] group-hover:opacity-100"
              }`}
            >
              {item.pinned ? (
                <PinOff className="h-3.5 w-3.5" />
              ) : (
                <Pin className="h-3.5 w-3.5" />
              )}
            </button>

            {!isRead && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkRead();
                }}
                title="Mark as read"
                aria-label="Mark as read"
                className="announcement-read-toggle inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-[#3a7d4e] bg-[#3a7d4e] px-2 text-[11.5px] font-medium text-white transition-colors hover:bg-[#2f7043]"
              >
                <Check className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mark read</span>
              </button>
            )}

            {isRead && (
              <div className="relative" data-read-menu>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMenu();
                  }}
                  title="More options"
                  aria-label="More options"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#8fa394] opacity-70 transition-colors hover:bg-[#f2f5f3] hover:text-[#3d4a41] group-hover:opacity-100"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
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
                        onMarkUnread();
                      }}
                      className="block w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#3d4a41] hover:bg-[#f2f7f3]"
                    >
                      Mark as unread
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin();
                      }}
                      className="block w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#3d4a41] hover:bg-[#f2f7f3]"
                    >
                      {item.pinned ? "Unpin notice" : "Pin notice"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Context Chips + Timestamp */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11.5px] font-medium ${
              isSystem
                ? "bg-amber-50 text-amber-800 border border-amber-200/70"
                : "bg-[#f1f5f2] text-[#2f4535] border border-[#e0e8e2]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isSystem ? "bg-amber-500" : "bg-[#3a7d4e]"
              }`}
            />
            {isSystem ? "System" : "In-App"}
          </span>

          {showCategoryChip && (
            <span className="inline-flex items-center rounded-md border border-[#e7ece8] bg-[#f8faf9] px-2 py-0.5 text-[11.5px] font-medium text-[#526356]">
              {item.tag}
            </span>
          )}

          {item.pinned && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#eaf4ee] px-2 py-0.5 text-[11.5px] font-medium text-[#2f7043]">
              <Pin className="h-3 w-3" />
              Pinned
            </span>
          )}

          <span className="text-[12px] text-[#8fa394]">{item.date}</span>
        </div>
      </div>
    </div>
  );
}

export default function ProfAnnouncements() {
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const {
    data: rawPosts,
    loading: loadingPosts,
    error: errorPosts,
    reload: reloadPosts,
  } = useResource<RawAnnouncement[]>("/announcements", []);
  const {
    data: rawNotifs,
    loading: loadingNotifs,
    error: errorNotifs,
    reload: reloadNotifs,
  } = useResource<RawNotification[]>("/notifications", []);

  const [readIds, setReadIds] = useState<Set<string>>(() =>
    loadSet(STORAGE_KEY),
  );
  const [unreadIds, setUnreadIds] = useState<Set<string>>(() =>
    loadSet(UNREAD_STORAGE_KEY),
  );
  const [pinOverrides, setPinOverrides] = useState<Record<string, boolean>>(
    () => loadPinOverrides(),
  );
  const [systemLogs, setSystemLogs] = useState<SystemNotificationLogEntry[]>(
    () => loadSystemNotificationLogs(),
  );

  useEffect(() => {
    const refreshLogs = () => setSystemLogs(loadSystemNotificationLogs());
    const onStorage = (e: StorageEvent) => {
      if (e.key === SYSTEM_NOTIF_LOG_STORAGE_KEY) refreshLogs();
    };
    window.addEventListener(SYSTEM_NOTIF_LOG_EVENT, refreshLogs);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SYSTEM_NOTIF_LOG_EVENT, refreshLogs);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const isItemRead = (p: UnifiedItem) =>
    !unreadIds.has(p.id) && (readIds.has(p.id) || Boolean(p.is_read));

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

  const handleRefresh = () => {
    reloadPosts();
    reloadNotifs();
    setSystemLogs(loadSystemNotificationLogs());
  };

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

    if (id.startsWith("sys:")) return;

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

    if (id.startsWith("sys:")) return;

    try {
      await saveResource(`/notifications/${id}/unread`, undefined, "PATCH");
    } catch (e) {
      console.warn("Failed to mark notification as unread:", e);
    }
  };

  const togglePin = (item: UnifiedItem) => {
    setOpenMenuId(null);
    setPinOverrides((prev) => {
      const next = { ...prev, [item.id]: !item.pinned };
      persistPinOverrides(next);
      return next;
    });
  };

  const unifiedItems = useMemo<UnifiedItem[]>(() => {
    const list: UnifiedItem[] = [];
    const seen = new Set<string>();

    const safePosts = Array.isArray(rawPosts) ? rawPosts : [];
    const safeNotifs = Array.isArray(rawNotifs) ? rawNotifs : [];

    for (const p of safePosts) {
      const title = p.title || "Announcement";
      const id = p.id || title.toLowerCase();
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const tag = p.tag || p.category || "General";
      const rawDate = p.date || p.publishedAt || p.createdAt;
      const basePinned = Boolean(p.pinned ?? p.isPinned);
      list.push({
        id,
        title,
        body: p.body || p.description || "",
        tag,
        source: "inapp",
        initials: title.slice(0, 2).toUpperCase(),
        pinned: pinOverrides[id] ?? basePinned,
        date: formatRelativeDate(rawDate),
        createdAtMs: toTimestampMs(rawDate),
      });
    }

    for (const n of safeNotifs) {
      const title = n.title || "Notification";
      const id = n.id || title.toLowerCase();
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const tag =
        n.category ||
        (n.type ? n.type.replace(/_/g, " ").toUpperCase() : "General");
      const basePinned = Boolean(n.pinned);
      list.push({
        id,
        title,
        body: n.body || n.description || "",
        tag,
        source: "inapp",
        initials: title.slice(0, 2).toUpperCase(),
        pinned: pinOverrides[id] ?? basePinned,
        date: formatRelativeDate(n.created_at),
        createdAtMs: toTimestampMs(n.created_at),
        is_read: n.is_read,
      });
    }

    for (const s of systemLogs) {
      const key = s.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const tag = tagFromSystemCategory(s.category);
      list.push({
        id: s.id,
        title: s.title || "System Notification",
        body: s.body || "",
        tag,
        source: "system",
        initials: (s.title || "SY").slice(0, 2).toUpperCase(),
        pinned: pinOverrides[s.id] ?? false,
        date: formatRelativeDate(s.created_at),
        createdAtMs: toTimestampMs(s.created_at),
      });
    }

    return list.sort(
      (a, b) =>
        (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
        b.createdAtMs - a.createdAtMs,
    );
  }, [rawPosts, rawNotifs, systemLogs, pinOverrides]);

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

  const unreadCount = useMemo(
    () => unifiedItems.filter((p) => !isItemRead(p)).length,
    [unifiedItems, readIds, unreadIds],
  );
  const systemCount = useMemo(
    () => unifiedItems.filter((p) => p.source === "system").length,
    [unifiedItems],
  );
  const inAppCount = unifiedItems.length - systemCount;
  const pinnedItems = useMemo(
    () => unifiedItems.filter((p) => p.pinned),
    [unifiedItems],
  );

  const tabOptions: { id: TabId; label: string; count: number }[] = [
    { id: "all", label: "All", count: unifiedItems.length },
    { id: "inapp", label: "In-App", count: inAppCount },
    { id: "system", label: "System", count: systemCount },
    { id: "unread", label: "Unread", count: unreadCount },
  ];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unifiedItems.filter((p) => {
      if (tab === "unread" && isItemRead(p)) return false;
      if (tab === "inapp" && p.source !== "inapp") return false;
      if (tab === "system" && p.source !== "system") return false;

      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.body.toLowerCase().includes(q) ||
        p.tag.toLowerCase().includes(q)
      );
    });
  }, [unifiedItems, tab, query, readIds, unreadIds]);

  const loading = loadingPosts || loadingNotifs;
  const error = errorPosts || errorNotifs;

  return (
    <div className="w-full space-y-4 pb-6">
      {/* Green ARIS Header */}
      <section
        className="relative overflow-hidden rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage: [
            "radial-gradient(circle at 88% 0%, rgba(58,125,78,0.40), transparent 46%)",
            "radial-gradient(circle at 0% 115%, rgba(58,125,78,0.20), transparent 42%)",
          ].join(", "),
        }}
      >
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" style={{ color: "#4a9d62" }} />
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                style={{ color: "#4a9d62" }}
              >
                Your updates
              </p>
            </div>
            <h1 className="mt-1.5 text-[24px] font-bold leading-tight tracking-tight text-white">
              Notifications
            </h1>
            <p
              className="mt-1 max-w-[540px] text-[13.5px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              View your in-app announcements and desktop system alerts.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {unreadCount > 0 ? (
              <GhostButton
                className="announcement-read-toggle"
                onClick={markAllAsRead}
              >
                <CheckCheck className="h-4 w-4 text-[#3a7d4e]" />
                Mark all as read
              </GhostButton>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12.5px] font-medium"
                style={{
                  color: "#c8d6cb",
                  background: "rgba(255,255,255,0.05)",
                  borderColor: "rgba(255,255,255,0.12)",
                }}
              >
                <Check className="h-3.5 w-3.5 text-[#4a9d62]" />
                All caught up
              </span>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              title="Refresh notifications"
              aria-label="Refresh notifications"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Segmented Filter Bar + Search */}
      <div className="announcement-filter-card flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="announcement-filter-tabs inline-flex w-full items-center gap-1 overflow-x-auto rounded-xl bg-[#eef2ef] p-1 sm:w-auto">
          {tabOptions.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-all ${
                  active
                    ? "bg-white text-[#111c14] shadow-2xs"
                    : "text-[#5a6b5e] hover:text-[#111c14]"
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.2 text-[11px] font-semibold ${
                    active
                      ? "bg-[#eef2ef] text-[#111c14]"
                      : "bg-[#e3e9e5] text-[#526356]"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full shrink-0 sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8fa394]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notifications..."
            className="h-9 w-full rounded-xl border border-[#e2e8e4] bg-white pl-8 pr-8 text-[12.5px] text-[#111c14] placeholder-[#8fa394] outline-none transition-colors focus:border-[#3a7d4e]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8fa394] hover:text-[#3d4a41]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact Pinned Bar (only visible when items are pinned) */}
      {pinnedItems.length > 0 && (
        <div className="announcement-pinned-card rounded-2xl border border-[#dce8df] bg-[#f7fbf8] p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[#2f7043]">
            <Pin className="h-3.5 w-3.5" />
            <span>Pinned ({pinnedItems.length})</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {pinnedItems.map((p) => (
              <div
                key={p.id}
                className="announcement-pinned-item flex items-center justify-between gap-2 rounded-xl border border-[#e3ece5] bg-white px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: BRAND }}
                  />
                  <div className="min-w-0">
                    <p
                      className="truncate text-[12.5px] font-medium text-[#111c14]"
                      title={p.title}
                    >
                      {p.title}
                    </p>
                    <p className="truncate text-[11px] text-[#7f9384]">
                      {p.source === "system" ? "System" : "In-App"} • {p.date}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => togglePin(p)}
                  title="Unpin notice"
                  aria-label={`Unpin ${p.title}`}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#7f9384] transition-colors hover:bg-[#eaf4ee] hover:text-[#2f7043]"
                >
                  <PinOff className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-[12px] text-red-600">{error}</p>}

      {/* Full-Page Notification Card List */}
      <div className="space-y-2.5">
        {!loading && visible.length === 0 ? (
          <div className="rounded-2xl border border-[#e7ece8] bg-white py-12 text-center">
            <p className="text-[13.5px] font-medium text-[#3d4a41]">
              No notifications found
            </p>
            <p className="mt-1 text-[12px] text-[#8fa394]">
              {query
                ? "Try clearing your search or switching tabs."
                : "New in-app and system alerts will appear here."}
            </p>
          </div>
        ) : (
          visible.map((item) => (
            <NotificationCard
              key={item.id}
              item={item}
              isRead={isItemRead(item)}
              menuOpen={openMenuId === item.id}
              onToggleMenu={() =>
                setOpenMenuId(openMenuId === item.id ? null : item.id)
              }
              onMarkRead={() => void markAsRead(item.id)}
              onMarkUnread={() => void markAsUnread(item.id)}
              onTogglePin={() => togglePin(item)}
            />
          ))
        )}
      </div>
    </div>
  );
}
