import type { JSX } from "react";

export const BRAND = "#3a7d4e";
export const BRAND_DARK = "#0d1a10";

export const icon = (path: JSX.Element) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-4.5 h-4.5"
  >
    {path}
  </svg>
);

export type NavItem = {
  path: string;
  label: string;
  icon: JSX.Element;
  children?: { path: string; label: string }[];
};

export const downloadNavIcon = icon(
  <>
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </>,
);

export const authenticatorNavIcon = icon(
  <>
    <path d="M12 11a2 2 0 00-2 2c0 1.5-.2 3-.6 4.5" />
    <path d="M14 13c0 2.5-.4 4.9-1.2 7" />
    <path d="M8.5 14.5c-.1 1.5-.4 3-1 4.4" />
    <path d="M16 14c0 2-.2 4-.7 5.8" />
    <path d="M12 7a6 6 0 00-6 6" />
    <path d="M18 13a6 6 0 00-12 0" />
    <path d="M12 3a10 10 0 00-10 10" />
    <path d="M22 13a10 10 0 00-2-6" />
  </>,
);

export const settingsNav: NavItem[] = [
  {
    path: "/admin/biometrics",
    label: "Authenticator",
    icon: authenticatorNavIcon,
  },
  {
    path: "/admin/settings/user",
    label: "User Settings",
    icon: icon(
      <>
        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </>,
    ),
  },
  {
    path: "/admin/settings/app",
    label: "App Settings",
    icon: icon(
      <>
        <line x1="4" y1="21" x2="4" y2="14" />
        <line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" />
        <line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" />
        <line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </>,
    ),
  },
];

export const adminAuthenticatorNav: NavItem[] = [];

export const adminMainNav: NavItem[] = [
  {
    path: "/admin/roles",
    label: "Staff roles",
    icon: icon(<path d="M4 5h16v14H4z M8 10h8 M8 14h5" />),
  },
  {
    path: "/admin/approvals/workflow",
    label: "Approval Flow",
    icon: icon(
      <>
        <circle cx="18" cy="18" r="3" />
        <circle cx="6" cy="6" r="3" />
        <path d="M6 9v12" />
        <path d="M18 9a9 9 0 00-9 9" />
      </>,
    ),
  },
  {
    path: "/admin/approvals",
    label: "Submissions Queue",
    icon: icon(
      <>
        <path d="M9 11l2 2 4-4" />
        <path d="M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />
      </>,
    ),
  },
];

// Professor-side variant (/prof)
export const profMainNav: NavItem[] = [
  {
    path: "/prof",
    label: "Overview",
    icon: icon(
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>,
    ),
  },
  {
    path: "/prof/notifications",
    label: "Notifications",
    icon: icon(
      <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />,
    ),
  },
  {
    path: "/prof/submit",
    label: "Submit",
    children: [
      { path: "/prof/submit", label: "AR" },
      { path: "/submit/dtr", label: "DTR" },
    ],
    icon: icon(
      <>
        <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
        <path d="M12 3v13M7 8l5-5 5 5" />
      </>,
    ),
  },
  {
    path: "/prof/history",
    label: "History",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>,
    ),
  },
];

export const profAuthenticatorNav: NavItem[] = [
  // {
  //   path: "/prof/dtr",
  //   label: "DTR",
  //   icon: icon(
  //     <>
  //       <circle cx="12" cy="12" r="9" />
  //       <path d="M12 7v5l3 2" />
  //       <path d="M5 4 3 6" />
  //       <path d="M19 4l2 2" />
  //     </>,
  //   ),
  // },
  {
    path: "/prof/transactions",
    label: "Punch Logs",
    icon: icon(
      <>
        <path d="M4 2v20l2-1.5L8 22l2-1.5 2 1.5 2-1.5 2 1.5 2-1.5 2 1.5V2l-2 1.5L16 2l-2 1.5L12 2l-2 1.5L8 2 6 3.5 4 2Z" />
        <path d="M8 8h8" />
        <path d="M8 12h8" />
        <path d="M8 16h5" />
      </>,
    ),
  },
];

export const profMeetNav: NavItem[] = [
  {
    path: "/prof/meet",
    label: "Google Meet",
    icon: icon(
      <>
        <rect x="3" y="6" width="12" height="12" rx="2" />
        <path d="m15 10 6-3v10l-6-3" />
      </>,
    ),
  },
  {
    path: "/prof/summaries",
    label: "Summaries",
    icon: icon(
      <>
        <path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z" />
        <path d="M19 11a7 7 0 01-14 0M4 20h16" />
      </>,
    ),
  },
];
export const profHelpNav: NavItem[] = [
  {
    path: "/prof/tickets",
    label: "Tickets",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
        <path d="M12 17h.01" />
      </>,
    ),
  },
];
export const staffHelpNav: NavItem[] = profHelpNav.map((item) => ({
  ...item,
  path: item.path.replace("/prof/", "/staff/"),
}));
export const profSettingsNav: NavItem[] = [
  {
    path: "/prof/biometrics",
    label: "Authenticator",
    icon: authenticatorNavIcon,
  },
  {
    path: "/prof/settings/faculty_load",
    label: "Faculty Load",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M10 11a4 4 0 100-8 4 4 0 000 8zM20 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />{" "}
      </>,
    ),
  },
  {
    path: "/prof/settings/preferences",
    label: "User Settings",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </>,
    ),
  },
  {
    path: "/prof/settings/app",
    label: "App Settings",
    icon: icon(
      <>
        <line x1="4" y1="21" x2="4" y2="14" />
        <line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" />
        <line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" />
        <line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </>,
    ),
  },
];

export const staffPermissionNav = [
  {
    permission: "link_biometric_ids",
    path: "/staff/devices",
    label: "Link biometric IDs",
    icon: icon(<path d="M6 12h12m-8-4-4 4 4 4" />),
  },
  {
    permission: "configure_payroll_rates",
    path: "/staff/payroll/settings",
    label: "Payroll rates",
    icon: icon(<path d="M3 5h18v14H3z M6 10h12" />),
  },
  {
    permission: "view_database_health",
    path: "/staff/database/health",
    label: "Database health",
    icon: icon(<path d="M2 12h5l3-7 4 14 3-7h5" />),
  },
];

export const staffMainNav: NavItem[] = [
  {
    path: "/staff",
    label: "Overview",
    icon: icon(
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>,
    ),
  },
  {
    path: "/staff/approvals",
    label: "Approvals",
    icon: icon(
      <>
        <path d="M9 11l2 2 4-4" />
        <path d="M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />
      </>,
    ),
  },
  {
    path: "/staff/notifications",
    label: "Notifications",
    icon: icon(
      <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />,
    ),
  },
];

export const staffSettingsNav: NavItem[] = [
  {
    path: "/prof/biometrics",
    label: "Authenticator",
    icon: authenticatorNavIcon,
  },
  {
    path: "/staff/settings",
    label: "User Settings",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </>,
    ),
  },
  {
    path: "/staff/settings/app",
    label: "App Settings",
    icon: icon(
      <>
        <line x1="4" y1="21" x2="4" y2="14" />
        <line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" />
        <line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" />
        <line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </>,
    ),
  },
];
