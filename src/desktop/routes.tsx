import { staffPermissionNav } from "@/config/navigation";
import { useResource } from "@/hooks/useResource";
import Devices from "@/pages/Admin/Devices";
import PayrollSettings from "@/pages/Admin/PayrollSettings";
import DatabaseHealth from "@/pages/Staff/DatabaseHealth";
import StaffRoles from "@/pages/Admin/StaffRoles";
import { createHashRouter, Navigate, useLocation } from "react-router";
import { useAuth } from "@/app/authContext";
import ProfRoot from "@/layouts/ProfessorLayout";
import ProfOverview from "@/pages/Professor/Overview";
import ProfAnnouncements from "@/pages/Professor/Announcements";
import ProfSubmit from "@/pages/Professor/Submit";
import ProfHistory from "@/pages/Professor/History";
import ProfHistoryDetail from "@/pages/Professor/HistoryDetail";
import ProfMeet from "@/pages/Professor/Meet";
import ProfSummaries from "@/pages/Professor/Summaries";
import Tickets from "@/pages/Professor/Tickets";
import UserSettings from "@/pages/Admin/UserSettings";
import AppSettings from "@/pages/Admin/AppSettings";
import AdminApprovalWorkflow from "@/pages/Admin/ApprovalWorkflow";
import StaffOverview from "@/pages/Staff/Overview";
import StaffApprovals from "@/pages/Staff/Approvals";
import StaffAnnouncements from "@/pages/Professor/Announcements";
import AuthenticatorPage from "@/pages/Biometrics/AuthenticatorPage";
import DtrLogsPage from "@/pages/Biometrics/DtrLogs";
import DtrSubmitPage from "@/pages/Professor/DtrSubmitPage";
import FacultyLoad from "@/pages/Professor/FacultyLoadData";

function StaffRootWithAuth() {
  const { signOut, user } = useAuth();
  const { pathname } = useLocation();
  const { data: permissions, loading } = useResource<string[]>(
    "/staff/permissions/me",
    [],
  );
  if (user.role !== "staff") {
    const redirect = user.role === "administrator" ? "/admin" : "/prof";
    return <Navigate to={redirect} replace />;
  }
  const required = staffPermissionNav.find(
    (item) => item.path === pathname,
  )?.permission;
  if (required && loading) return <p>Loading permissions?</p>;
  if (required && !permissions.includes(required))
    return <Navigate to="/staff" replace />;
  return <ProfRoot onSignOut={signOut} user={user} permissions={permissions} />;
}

function AdministratorRootWithAuth() {
  const { signOut, user } = useAuth();
  if (user.role !== "administrator") return <Navigate to="/" replace />;
  return <ProfRoot onSignOut={signOut} user={user} />;
}

function DesktopHome() {
  const { user } = useAuth();
  const home =
    user.role === "administrator"
      ? "/admin"
      : user.role === "staff"
        ? "/staff"
        : "/prof";
  return <Navigate to={home} replace />;
}

function ProfessorRootWithAuth() {
  const { signOut, user } = useAuth();
  if (user.role !== "professor") {
    const redirect = user.role === "administrator" ? "/admin" : "/staff";
    return <Navigate to={redirect} replace />;
  }
  return <ProfRoot onSignOut={signOut} user={user} />;
}

export const desktopRouter = createHashRouter([
  {
    path: "/admin",
    Component: AdministratorRootWithAuth,
    children: [
      {
        index: true,
        element: <Navigate to="/admin/biometrics" replace />,
      },
      { path: "biometrics", Component: AuthenticatorPage },
      { path: "roles", Component: StaffRoles },
      { path: "approvals/workflow", Component: AdminApprovalWorkflow },
      { path: "approvals", Component: StaffApprovals },
      {
        path: "settings/system",
        element: <Navigate to="/admin/settings/app" replace />,
      },
      { path: "settings/app", Component: AppSettings },
      { path: "settings/user", Component: UserSettings },
      { path: "*", element: <Navigate to="/admin/biometrics" replace /> },
    ],
  },
  {
    path: "/staff",
    Component: StaffRootWithAuth,
    children: [
      { index: true, Component: StaffOverview },
      { path: "devices", Component: Devices },
      { path: "payroll/settings", Component: PayrollSettings },
      { path: "database/health", Component: DatabaseHealth },
      { path: "approvals", Component: StaffApprovals },
      { path: "approvals/workflow", Component: AdminApprovalWorkflow },
      { path: "announcements", Component: StaffAnnouncements },
      { path: "notifications", Component: StaffAnnouncements },
      { path: "tickets", Component: Tickets },
      { path: "support", element: <Navigate to="/staff/tickets" replace /> },
      { path: "chat", element: <Navigate to="/staff/tickets" replace /> },
      { path: "settings", Component: UserSettings },
      { path: "settings/app", Component: AppSettings },
      {
        path: "settings/system",
        element: <Navigate to="/staff/settings/app" replace />,
      },
      { path: "*", Component: StaffOverview },
    ],
  },
  {
    path: "/prof",
    Component: ProfessorRootWithAuth,
    children: [
      { index: true, Component: ProfOverview },
      { path: "announcements", Component: ProfAnnouncements },
      { path: "notifications", Component: ProfAnnouncements },
      { path: "submit", Component: ProfSubmit },
      { path: "submit/dtr", Component: DtrSubmitPage },
      { path: "history", Component: ProfHistory },
      { path: "history/:id", Component: ProfHistoryDetail },
      { path: "biometrics", Component: AuthenticatorPage },
      // { path: "dtr", Component: DtrPage },
      { path: "transactions", Component: DtrLogsPage },
      { path: "meet", Component: ProfMeet },
      { path: "summaries", Component: ProfSummaries },
      { path: "tickets", Component: Tickets },
      { path: "support", element: <Navigate to="/prof/tickets" replace /> },
      { path: "chat", element: <Navigate to="/prof/tickets" replace /> },
      {
        path: "settings/system",
        element: <Navigate to="/prof/settings/app" replace />,
      },
      { path: "settings/app", Component: AppSettings },
      { path: "settings/preferences", Component: UserSettings },
      { path: "settings/faculty_load", Component: FacultyLoad },
      {
        path: "settings/user",
        element: <Navigate to="/prof/settings/preferences" replace />,
      },
      { path: "*", Component: ProfOverview },
    ],
  },
  {
    path: "/submit/dtr",
    Component: ProfessorRootWithAuth,
    children: [{ index: true, Component: DtrSubmitPage }],
  },
  { path: "/", Component: DesktopHome },
  { path: "*", Component: DesktopHome },
]);
