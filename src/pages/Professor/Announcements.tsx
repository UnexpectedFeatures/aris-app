import { useState, useMemo, useEffect } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Inbox,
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
import { Badge, Card, GhostButton } from "@/components/ui";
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

type TabId = "all" | "inapp" | "system" | "unread";

const STORAGE_KEY = "aris_app_read_notifications";
const UNREAD_STORAGE_KEY = "aris_app_unread_overrides";
const PINNED_STORAGE_KEY = "aris_app_pinned_overrides";
const NOTIF_PAGE_SIZE = 10;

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

function NotificationRow({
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
      className={`announcement-card group relative flex items-start gap-3.5 px-5 py-4 cursor-pointer transition-colors ${
        isRead ? "bg-white hover:bg-[#fafbfa]" : "bg-[#fafbfa] hover:bg-white"
      }`}
    >
      {/* Left Unread Bar */}
      {!isRead && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-[#3a7d4e]"
        />
      )}

      {/* Icon */}
      <div
        className={`announcement-avatar mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          isSystem
            ? "bg-[#fef4e1] text-[#b54708]"
            : "bg-[#eaf4ee] text-[#2f7043]"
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p className="announcement-title truncate text-[14px] text-[#111c14]">
              <span className={isRead ? "font-medium" : "font-semibold"}>
                {item.title}
              </span>
            </p>
            {!isRead && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-[#3a7d4e]"
                title="Unread"
              />
            )}
            <Badge tone={isSystem ? "amber" : "green"} dot>
              {isSystem ? "System" : "In-App"}
            </Badge>
            {showCategoryChip && <Badge tone="gray">{item.tag}</Badge>}
            {item.pinned && (
              <Badge tone="green">
                <Pin className="h-3 w-3" />
                Pinned
              </Badge>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="mr-1 text-[11.5px] font-medium text-[#8fa394]">
              {item.date}
            </span>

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
                  ? "border-[#b9d8c1] bg-[#eaf4ee] text-[#2f7043]"
                  : "border-transparent text-[#8fa394] opacity-70 hover:border-[#e2e8e4] hover:bg-white hover:text-[#3d4a41] group-hover:opacity-100"
              }`}
            >
              {item.pinned ? (
                <PinOff className="h-3.5 w-3.5" />
              ) : (
                <Pin className="h-3.5 w-3.5" />
              )}
            </button>

            {!isRead ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkRead();
                }}
                title="Mark as read"
                aria-label="Mark as read"
                className="announcement-read-toggle inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-[#3a7d4e] bg-[#3a7d4e] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#2f7043]"
              >
                <Check className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mark read</span>
              </button>
            ) : (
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
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#8fa394] opacity-70 transition-colors hover:bg-[#eef1ef] hover:text-[#3d4a41] group-hover:opacity-100"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-20 mt-1 min-w-[150px] overflow-hidden rounded-xl border border-[#e2e8e4] bg-white py-1 shadow-lg"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkUnread();
                      }}
                      className="block w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#3d4a41] hover:bg-[#fafbfa]"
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
                      className="block w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#3d4a41] hover:bg-[#fafbfa]"
                    >
                      {item.pinned ? "Unpin notice" : "Pin notice"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {item.body && (
          <p className="mt-1 text-[13px] leading-relaxed text-[#5a6b5e] line-clamp-2">
            {item.body}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ProfAnnouncements() {
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [tab, query]);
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

  const totalPages = Math.max(1, Math.ceil(visible.length / NOTIF_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * NOTIF_PAGE_SIZE;
  const pageItems = visible.slice(startIdx, startIdx + NOTIF_PAGE_SIZE);

  return (
    <div className="flex min-h-full w-full flex-col gap-4 pb-4">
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

      {/* Main Cohesive Inbox Card */}
      <Card className="flex flex-1 flex-col overflow-hidden p-0">
        {/* Toolbar */}
        <div className="announcement-filter-card flex flex-col gap-3 border-b border-[#eef1ef] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="announcement-filter-tabs inline-flex w-full items-center gap-1 overflow-x-auto rounded-xl bg-[#eef1ef] p-1 sm:w-auto">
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
                        ? "bg-[#eef1ef] text-[#111c14]"
                        : "bg-[#fafbfa] text-[#5a6b5e]"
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

        {/* Pinned Strip (only visible when items are pinned) */}
        {pinnedItems.length > 0 && (
          <div className="announcement-pinned-card border-b border-[#eef1ef] bg-[#fafbfa] px-5 py-3">
            <div className="mb-2 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-[#2f7043]">
              <Pin className="h-3.5 w-3.5" />
              <span>Pinned ({pinnedItems.length})</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {pinnedItems.map((p) => (
                <div
                  key={p.id}
                  className="announcement-pinned-item flex items-center justify-between gap-2 rounded-xl border border-[#e7ece9] bg-white px-3 py-2"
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
                      <p className="truncate text-[11px] text-[#8fa394]">
                        {p.source === "system" ? "System" : "In-App"} • {p.date}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePin(p)}
                    title="Unpin notice"
                    aria-label={`Unpin ${p.title}`}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#8fa394] transition-colors hover:bg-[#eef1ef] hover:text-[#2f7043]"
                  >
                    <PinOff className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <p className="px-5 pt-3 text-[12px] text-red-600">{error}</p>
        )}

        {/* Notification Feed */}
        {!loading && visible.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#eef1ef] text-[#5a6b5e]">
              <Inbox className="h-5 w-5" />
            </span>
            <p className="mt-3 text-[14px] font-semibold text-[#111c14]">
              No notifications found
            </p>
            <p className="mt-1 max-w-xs text-[12.5px] text-[#8fa394]">
              {query
                ? "Try clearing your search or switching filter tabs."
                : "New in-app announcements and desktop alerts will appear here."}
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-[#eef1ef]">
              {pageItems.map((item) => (
                <NotificationRow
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
              ))}
            </div>

            {visible.length > 0 && (
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#eef1ef] bg-[#fafbfa] px-5 py-3 text-[12px] text-[#5a6b5e]">
                <span>
                  Showing {startIdx + 1}–
                  {Math.min(startIdx + NOTIF_PAGE_SIZE, visible.length)} of{" "}
                  {visible.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 cursor-pointer items-center rounded-xl border border-[#e2e8e4] bg-white px-3 text-[12px] font-medium text-[#3d4a41] transition-colors hover:bg-[#fafbfa] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <span className="px-2 text-[12px] font-medium text-[#111c14]">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex h-8 cursor-pointer items-center rounded-xl border border-[#e2e8e4] bg-white px-3 text-[12px] font-medium text-[#3d4a41] transition-colors hover:bg-[#fafbfa] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
