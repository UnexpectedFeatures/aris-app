import { useEffect, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { loadAppPreferences } from "@/services/appPreferences";
import { isDemoMode, loadResource } from "@/services/dataSource";
import { playNotificationChime } from "@/services/soundCue";
import { supabase } from "@/services/supabase";
import { sendWindowsNotification } from "@/services/windowsNotifications";
import { useMeetSession } from "@/stores/meetSessionStore";

type RawNotification = {
  id?: string;
  title?: string;
  description?: string;
  body?: string;
  is_read?: boolean;
};

type RawAuditEntry = {
  id?: string;
  reference?: string;
  type?: string;
  target?: string;
  period?: string;
  result?: string;
  status?: string;
  arStatus?: string;
  dtrStatus?: string;
  remarks?: string;
  rejectionReason?: string;
  record?: {
    reference?: string;
    period?: string;
    submissionStatus?: string;
    remarks?: string;
    rejectionReason?: string;
  };
};

type RawAuditResponse = RawAuditEntry[] | { logs?: RawAuditEntry[] };

function isRejectedStatus(status?: string): boolean {
  if (!status) return false;
  return /reject|disapprove|return/i.test(status);
}

function isApprovedStatus(status?: string): boolean {
  if (!status) return false;
  return /^(approved|completed|verified)$/i.test(status.trim());
}

/**
 * Background host mounted once while authenticated. Watches Supabase support
 * ticket changes, AR/DTR rejections/approvals, and new ARIS notifications,
 * dispatching native Windows toasts.
 */
export default function NotificationWatcherHost({
  userEmail,
}: {
  userEmail?: string | null;
}) {
  const { activeCall } = useMeetSession();
  const activeMeetRef = useRef(Boolean(activeCall));
  activeMeetRef.current = Boolean(activeCall);

  const seenNotificationIdsRef = useRef<Set<string> | null>(null);
  const seenAuditStatusRef = useRef<Map<string, string> | null>(null);

  // 1. Watch real-time support ticket & message events
  useEffect(() => {
    if (!isTauri() || isDemoMode || !supabase) return;

    const channel = supabase
      .channel(`aris-win-notif-tickets-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "support_tickets" },
        (payload) => {
          const row = payload.new as { title?: string } | null;
          void sendWindowsNotification({
            title: "New Support Ticket",
            body: row?.title
              ? `Ticket opened: ${row.title}`
              : "A new support ticket was submitted.",
            category: "tickets",
            activeMeet: activeMeetRef.current,
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "support_ticket_messages" },
        (payload) => {
          const row = payload.new as { message?: string; text?: string } | null;
          const preview = (row?.message || row?.text || "").trim();
          void sendWindowsNotification({
            title: "New Support Reply",
            body: preview
              ? preview.slice(0, 120)
              : "You received a new reply on a support ticket.",
            category: "tickets",
            activeMeet: activeMeetRef.current,
          });
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, []);

  // 2. Poll /notifications for newly arrived unread submission/announcement alerts
  useEffect(() => {
    if (!isTauri() || isDemoMode) return;
    let cancelled = false;

    const checkNotifications = async () => {
      try {
        const items = await loadResource<RawNotification[]>(
          "/notifications",
          [],
        );
        if (cancelled || !Array.isArray(items)) return;

        const currentIds = new Set(
          items.map((item) => item.id).filter((id): id is string => Boolean(id)),
        );

        // Baseline on first fetch so existing history does not spam on login
        if (seenNotificationIdsRef.current === null) {
          seenNotificationIdsRef.current = currentIds;
          return;
        }

        const unseenUnread = items.filter(
          (item) =>
            item.id &&
            !seenNotificationIdsRef.current!.has(item.id) &&
            item.is_read !== true,
        );

        for (const item of unseenUnread.slice(0, 3)) {
          void sendWindowsNotification({
            title: item.title || "ARIS Notification",
            body:
              item.description ||
              item.body ||
              "You have a new update in ARIS.",
            category: "submissions",
            activeMeet: activeMeetRef.current,
            skipLog: true,
          });
        }

        seenNotificationIdsRef.current = currentIds;
      } catch {
        // Non-blocking background poll
      }
    };

    void checkNotifications();
    const timer = window.setInterval(() => {
      void checkNotifications();
    }, 10_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  // 3. Poll /audit for AR/DTR rejections and completed approvals
  useEffect(() => {
    if (!isTauri() || isDemoMode || !userEmail) return;
    let cancelled = false;

    const checkAuditTransitions = async () => {
      try {
        const endpoint = `/audit?email=${encodeURIComponent(userEmail)}`;
        const raw = await loadResource<RawAuditResponse>(endpoint, []);
        if (cancelled) return;

        const logs = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.logs)
            ? raw.logs
            : [];

        const nextMap = new Map<string, string>();
        const newlyRejected: { entry: RawAuditEntry; status: string }[] = [];
        const newlyApproved: { entry: RawAuditEntry; status: string }[] = [];

        for (const entry of logs) {
          const key =
            entry.id || entry.record?.reference || entry.reference;
          if (!key) continue;
          const status =
            entry.result ??
            entry.status ??
            entry.record?.submissionStatus ??
            (entry.type === "DTR" ? entry.dtrStatus : entry.arStatus) ??
            "";
          nextMap.set(key, status);

          if (seenAuditStatusRef.current !== null) {
            const prevStatus = seenAuditStatusRef.current.get(key);
            if (prevStatus !== status) {
              if (isRejectedStatus(status)) {
                newlyRejected.push({ entry, status });
              } else if (isApprovedStatus(status)) {
                newlyApproved.push({ entry, status });
              }
            }
          }
        }

        if (seenAuditStatusRef.current === null) {
          seenAuditStatusRef.current = nextMap;
          return;
        }

        seenAuditStatusRef.current = nextMap;

        for (const { entry, status } of newlyRejected.slice(0, 3)) {
          const kind = entry.type === "DTR" ? "DTR" : "AR";
          const label =
            entry.record?.reference ||
            entry.reference ||
            entry.target ||
            entry.record?.period ||
            entry.period ||
            "Submission";
          const reason =
            entry.rejectionReason ||
            entry.remarks ||
            entry.record?.rejectionReason ||
            entry.record?.remarks;
          if (loadAppPreferences().soundEffects) {
            playNotificationChime();
          }
          void sendWindowsNotification({
            title: `${kind} ${status || "Rejected"}`,
            body: reason
              ? `${label}: ${reason}`
              : `${label} was ${status.toLowerCase()}. Open History to review and resubmit.`,
            category: "submissions",
            activeMeet: activeMeetRef.current,
          });
        }

        for (const { entry, status } of newlyApproved.slice(0, 3)) {
          const kind = entry.type === "DTR" ? "DTR" : "AR";
          const label =
            entry.record?.reference ||
            entry.reference ||
            entry.target ||
            entry.record?.period ||
            entry.period ||
            "Submission";
          if (loadAppPreferences().soundEffects) {
            playNotificationChime();
          }
          void sendWindowsNotification({
            title: `${kind} ${status || "Approved"}`,
            body: `${label} has completed the full approval flow.`,
            category: "submissions",
            activeMeet: activeMeetRef.current,
          });
        }
      } catch {
        // Non-blocking background poll
      }
    };

    void checkAuditTransitions();
    const timer = window.setInterval(() => {
      void checkAuditTransitions();
    }, 5_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [userEmail]);

  return null;
}
