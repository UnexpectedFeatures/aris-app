import { Outlet, useLocation, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import {
  LAST_ROUTE_KEY,
  loadAppPreferences,
} from "@/services/appPreferences";
import arisLogo from "@/assets/brand/image.png";
import {
  BRAND,
  BRAND_DARK,
  profMainNav,
  profMeetNav,
  profAuthenticatorNav,
  adminAuthenticatorNav,
  adminMainNav,
  profHelpNav,
  profSettingsNav,
  settingsNav as adminSettingsNav,
  staffMainNav,
  staffPermissionNav,
  staffHelpNav,
  staffSettingsNav,
  type NavItem,
} from "@/config/navigation";
import type { UserAccount } from "@/data/demoAccounts";
import {
  GhostButton,
  Modal,
  PrimaryButton,
} from "@/components/ui";

/* sidebar tokens */
const SIDEBAR_LABEL = "#5f8c6c";
const SIDEBAR_MUTED = "#6f8f78";
const SIDEBAR_ICON_ACTIVE = "#8fd4a8";

const isPathOrDescendant = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

const isSubmitRoute = (pathname: string) =>
  isPathOrDescendant(pathname, "/submit") ||
  isPathOrDescendant(pathname, "/prof/submit");

function isSubmitChildActive(pathname: string, path: string, label: string) {
  if (label === "AR") {
    return (
      pathname === path ||
      isPathOrDescendant(pathname, "/submit/accomplishment")
    );
  }
  if (label === "DTR") {
    return (
      isPathOrDescendant(pathname, path) ||
      isPathOrDescendant(pathname, "/prof/submit/dtr")
    );
  }
  return pathname === path;
}

export default function ProfRoot({
  onSignOut,
  user,
  permissions = [],
}: {
  onSignOut: () => void;
  user: UserAccount;
  permissions?: string[];
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const isStaff = user.role === "staff";
  const isAdmin = user.role === "administrator";
  const mainNav: NavItem[] = isAdmin ? adminMainNav : isStaff ? [...staffMainNav, ...staffPermissionNav.filter(item => permissions.includes(item.permission))] : profMainNav;
  const authenticatorNav = isAdmin
    ? adminAuthenticatorNav
    : profAuthenticatorNav;
  const meetNav = isStaff || isAdmin ? [] : profMeetNav;
  const helpNav = isAdmin ? [] : isStaff ? staffHelpNav : profHelpNav;
  const settingsNav = isAdmin
    ? adminSettingsNav
    : isStaff
      ? staffSettingsNav
      : profSettingsNav;
  const homePath = isAdmin ? "/admin" : isStaff ? "/staff" : "/prof";
  const restoredRouteRef = useRef(false);

  useEffect(() => {
    const prefs = loadAppPreferences();
    if (!prefs.rememberLastRoute) return;
    if (!restoredRouteRef.current) {
      restoredRouteRef.current = true;
      const saved = localStorage.getItem(LAST_ROUTE_KEY);
      if (
        saved &&
        saved !== location.pathname &&
        saved.startsWith(homePath)
      ) {
        navigate(saved, { replace: true });
        return;
      }
    }
    localStorage.setItem(LAST_ROUTE_KEY, location.pathname);
  }, [homePath, location.pathname, navigate]);

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = user.name.split(" ")[0];

  const confirmSignOut = () => {
    setShowSignOutConfirm(false);
    onSignOut();
  };

  const NavButton = ({ item }: { item: NavItem }) => {
    const hasSubmenu = !!item.children?.length;
    const submenuOpen = hasSubmenu && isSubmitRoute(location.pathname);
    const active =
      location.pathname === item.path ||
      submenuOpen ||
      !!item.children?.some((child) =>
        isSubmitChildActive(location.pathname, child.path, child.label),
      );
    return (
      <button
        onClick={() => navigate(item.path)}
        aria-expanded={hasSubmenu ? submenuOpen : undefined}
        aria-controls={hasSubmenu ? "submit-navigation-submenu" : undefined}
        title={sidebarCollapsed ? item.label : undefined}
        aria-label={sidebarCollapsed ? item.label : undefined}
        className={`group mb-0.5 flex min-h-10 items-center rounded-xl py-2 text-left text-[13px] font-medium transition-all duration-150 ${
          sidebarCollapsed
            ? "mx-auto w-9 justify-center px-0"
            : "w-full gap-3 px-3"
        } ${
          active
            ? "bg-[#3a7d4e]/30 text-white"
            : "text-[#9fbba8] hover:bg-white/[0.06] hover:text-white"
        }`}
      >
        <span
          className="flex-shrink-0"
          style={{
            opacity: active ? 1 : 0.8,
            color: active ? SIDEBAR_ICON_ACTIVE : undefined,
          }}
        >
          {item.icon}
        </span>
        {!sidebarCollapsed && (
          <>
            <span className="flex-1">{item.label}</span>
            {hasSubmenu ? (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className={`h-3.5 w-3.5 transition-[opacity,transform] duration-200 ${
                  active ? "opacity-100" : "opacity-0"
                } group-focus:opacity-100 ${submenuOpen ? "rotate-90" : ""}`}
                aria-hidden="true"
              >
                <path d="M9 18l6-6-6-6" />
              </svg>
            ) : (
              active && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-3.5 w-3.5"
                >
                  <path d="M9 18l6-6-6-6" />
                </svg>
              )
            )}
          </>
        )}
      </button>
    );
  };

  const sectionLabel = (text: string, first = false) =>
    sidebarCollapsed ? null : (
      <p
        className={`px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest ${
          first ? "pt-2" : "pt-4"
        }`}
        style={{ color: SIDEBAR_LABEL }}
      >
        {text}
      </p>
    );

  return (
    <div
      className="flex h-svh w-full overflow-hidden px-2 py-2 gap-2 lg:h-screen lg:w-screen lg:px-4 lg:pb-4 lg:pt-6 lg:gap-4"
      style={{
        fontFamily: "'DM Sans', 'Inter', system-ui, sans-serif",
        background: "#eef1ef",
      }}
    >
      {/* sidebar */}
      <aside
        className={`hidden select-none overflow-hidden rounded-3xl transition-[width] duration-200 lg:flex lg:h-full lg:flex-shrink-0 lg:flex-col ${
          sidebarCollapsed ? "lg:w-[4.5rem]" : "lg:w-60"
        }`}
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage:
            "radial-gradient(circle at 0% 0%, rgba(58,125,78,0.30), transparent 52%), radial-gradient(circle at 100% 100%, rgba(58,125,78,0.12), transparent 45%)",
          boxShadow: "0 1px 2px rgba(16,32,20,0.10)",
        }}
      >
        <div
          className={`flex ${
            sidebarCollapsed
              ? "flex-col items-center gap-2 px-2 pb-4 pt-5"
              : "items-center gap-3 px-4 pb-4 pt-5"
          }`}
        >
          <div
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl"
            style={{
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.09)",
            }}
          >
            <img src={arisLogo} alt="ARIS" className="h-6 w-6 object-contain" />
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-none tracking-wide text-white">
                ARIS
              </p>
              <p className="mt-1 text-[11px]" style={{ color: SIDEBAR_MUTED }}>
                {isAdmin
                  ? "Administrator"
                  : isStaff
                    ? (user.staffStage ?? "Staff")
                    : "Professor"}
              </p>
            </div>
          )}
          <button
            type="button"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebarCollapsed((value) => !value)}
            className={`${
              sidebarCollapsed ? "" : "ml-auto"
            } hidden h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/10 text-[#9fbba8] transition-colors hover:bg-white/20 hover:text-white lg:flex`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4"
            >
              <path d={sidebarCollapsed ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
            </svg>
          </button>
        </div>

        <nav
          className={`flex-1 overflow-y-auto ${
            sidebarCollapsed ? "px-0" : "px-3"
          }`}
        >
          {mainNav.length > 0 && (
            <>
              {sectionLabel("Main", true)}
              {mainNav.map((item) => (
                <div key={item.path}>
                  <NavButton item={item} />
                  {!sidebarCollapsed && item.children && (
                    <div
                      id="submit-navigation-submenu"
                      aria-hidden={!isSubmitRoute(location.pathname)}
                      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                        isSubmitRoute(location.pathname)
                          ? "grid-rows-[1fr] opacity-100"
                          : "grid-rows-[0fr] opacity-0"
                      }`}
                    >
                      <div className="min-h-0 overflow-hidden">
                        {item.children.map((child) => {
                          const active = isSubmitChildActive(
                            location.pathname,
                            child.path,
                            child.label,
                          );
                          return (
                            <button
                              key={child.path}
                              onClick={() => navigate(child.path)}
                              aria-current={active ? "page" : undefined}
                              tabIndex={
                                isSubmitRoute(location.pathname) ? 0 : -1
                              }
                              className={`mb-0.5 w-full rounded-xl py-1.5 pl-11 pr-3 text-left text-[12px] transition-colors ${
                                active
                                  ? "bg-white/10 font-semibold text-white"
                                  : "font-normal text-[#7f9d88] hover:bg-white/[0.05] hover:text-white"
                              }`}
                            >
                              {child.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
          {authenticatorNav.length > 0 && (
            <>
              {sectionLabel("Attendance")}
              {authenticatorNav.map((item) => (
                <NavButton key={item.path} item={item} />
              ))}
            </>
          )}
          {meetNav.length > 0 && (
            <>
              {sectionLabel("Class")}
              {meetNav.map((item) => (
                <NavButton key={item.path} item={item} />
              ))}
            </>
          )}
          {helpNav.length > 0 && (
            <>
              {sectionLabel("Support")}
              {helpNav.map((item) => (
                <NavButton key={item.path} item={item} />
              ))}
            </>
          )}
          {sectionLabel("Settings")}
          {settingsNav.map((item) => (
            <NavButton key={item.path} item={item} />
          ))}{" "}
        </nav>
        <div className="p-3">
          {!sidebarCollapsed && (
            <div
              className="flex cursor-pointer items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-white/10"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.07)",
              }}
              onClick={() =>
                navigate(
                  isAdmin
                    ? "/admin/settings/user"
                    : isStaff
                      ? "/staff/settings"
                      : "/prof/settings/preferences",
                )
              }
            >
              <div
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                style={{ background: BRAND }}
              >
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-semibold text-white">
                  {user.name}
                </p>
                <p
                  className="truncate text-[11px]"
                  style={{ color: SIDEBAR_MUTED }}
                >
                  {user.email}
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            title={sidebarCollapsed ? "Logout" : undefined}
            aria-label={sidebarCollapsed ? "Logout" : undefined}
            onClick={() => setShowSignOutConfirm(true)}
            className={`mt-1 flex w-full items-center gap-2 rounded-xl py-2 text-left text-[13px] font-medium text-[#9fbba8] transition-colors hover:bg-white/[0.06] hover:text-[#f08a7e] ${
              sidebarCollapsed ? "justify-center px-0" : "px-2"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5 flex-shrink-0"
              aria-hidden="true"
            >
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            {!sidebarCollapsed && "Logout"}
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden flex shrink-0 gap-1 overflow-x-auto pb-2"
        >
          {[
            ...mainNav.flatMap((item) => {
              const submenuItems =
                item.children && isSubmitRoute(location.pathname)
                  ? item.children.map((child) => ({
                      ...child,
                      icon: item.icon,
                    }))
                  : [];
              return [item, ...submenuItems];
            }),
            ...authenticatorNav,
            ...meetNav,
            ...helpNav,
            ...settingsNav,
          ].map((item) => (
            <button
              key={`${item.path}-${item.label}`}
              onClick={() => navigate(item.path)}
              aria-current={
                location.pathname === item.path ? "page" : undefined
              }
              className="flex h-9 flex-shrink-0 items-center gap-2 rounded-lg px-3 text-[12px] font-medium"
              style={{
                background:
                  location.pathname === item.path ? "#e6f1e9" : "#fff",
                color: location.pathname === item.path ? BRAND : "#5a6b5e",
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="lg:hidden mb-2 flex min-w-0 flex-shrink-0 items-center gap-2 border-b border-[#e2e8e4] px-1 pb-2">
          <span
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
            style={{ background: BRAND }}
          >
            {user.name.slice(0, 2).toUpperCase()}
          </span>
          <span
            className="min-w-0 flex-1 truncate text-[12px] font-medium"
            style={{ color: "#3d4a41" }}
          >
            {user.name}
          </span>
          <button
            onClick={() => setShowSignOutConfirm(true)}
            className="flex-shrink-0 px-2 py-1 text-[12px] font-semibold"
            style={{ color: BRAND }}
          >
            Sign out
          </button>
        </div>
        {location.pathname === homePath && !isAdmin && (
          <header className="flex flex-shrink-0 flex-col gap-3 pb-4 pl-1 pr-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1
                className="text-[26px] font-bold leading-tight tracking-tight"
                style={{ color: "#111c14" }}
              >
                {greeting}, {firstName}
              </h1>
              <p className="mt-1 text-[13.5px]" style={{ color: "#8fa394" }}>
                {isStaff
                  ? "Welcome back to ARIS."
                  : "Here's where your AR / DTR submissions stand today."}
              </p>
            </div>
            {!isStaff && (
              <PrimaryButton
                onClick={() => navigate("/prof/submit")}
                className="professor-cta"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-4 w-4"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                New Submission
              </PrimaryButton>
            )}
          </header>
        )}

        <main className="flex-1 overflow-y-auto min-h-0 pr-1">
          <Outlet />
        </main>
      </div>
      <Modal
        isOpen={showSignOutConfirm}
        onClose={() => setShowSignOutConfirm(false)}
        title="Confirm Sign Out"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#fbecec] text-[#c0392b]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-7 h-7"
            >
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </div>
        }
        actions={
          <>
            <GhostButton onClick={() => setShowSignOutConfirm(false)}>
              Cancel
            </GhostButton>
            <PrimaryButton onClick={confirmSignOut}>Sign Out</PrimaryButton>
          </>
        }
      >
        Are you sure you want to sign out of ARIS?
      </Modal>
    </div>
  );
}