import { useEffect, useRef, useState, useMemo } from "react";
import { Camera, CheckCircle2, KeyRound, Pencil, ShieldCheck } from "lucide-react";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { useAuth } from "@/app/authContext";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";
import getBaseUrl from "@/utils/GetBaseUrl";
import PhotoCropModal from "@/components/PhotoCropModal";
import ProfileDetailsModal, {
  ProfileModalData,
} from "@/components/ProfileDetailsModal";
import { Card, Toggle, Badge } from "@/components/ui";

/* Design tokens (all from the existing ARIS palette) */
const INK = "#111c14";
const MUTED = "#8fa394";
const SOFT = "#5a6b5e";
const BRAND_LIGHT = "#4a9d62";

function formatPhilippinePhoneNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const mobileNumber = digits.startsWith("63")
    ? digits.slice(2)
    : digits.startsWith("0")
      ? digits.slice(1)
      : digits;

  if (mobileNumber.length !== 10) return `+63 ${mobileNumber}`;
  return `+63 ${mobileNumber.slice(0, 3)} ${mobileNumber.slice(3, 6)} ${mobileNumber.slice(6)}`;
}

function Row({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="user-settings-preference-row flex min-h-[56px] flex-1 items-center justify-between gap-4 border-t first:border-t-0"
      style={{ borderColor: "#f2f4f2" }}
    >
      <div className="min-w-0 pr-2">
        <p className="text-[13.5px] font-medium" style={{ color: INK }}>
          {title}
        </p>
        <p className="mt-0.5 text-[12.5px]" style={{ color: MUTED }}>
          {desc}
        </p>
      </div>
      {children}
    </div>
  );
}

function Field({
  label,
  value,
  empty,
}: {
  label: string;
  value: string;
  empty?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[11.5px] font-medium" style={{ color: "#536258" }}>
        {label}
      </p>
      <p
        title={value}
        className="user-settings-info-panel truncate rounded-xl border px-3 py-2.5 text-[13.5px]"
        style={{
          background: "#fafbfa",
          borderColor: "#eef1ef",
          color: empty ? MUTED : INK,
          fontWeight: empty ? 400 : 500,
        }}
      >
        {value}
      </p>
    </div>
  );
}

const defaultPreferences = { desktop: true, weekly: true, mentions: false };

type UserProfileData = {
  id?: string;
  employee_id?: string;
  default_campus?: string;
  firstname?: string;
  middlename?: string | null;
  lastname?: string;
  email?: string;
  department?: string | null;
  position?: string | null;
  phone?: string | null;
  address?: string | null;
  avatar_url?: string | null;
  provider?: string | null;
  status?: string | null;
  is_banned?: boolean;
  created_at?: string | null;
};

export default function UserSettings() {
  const { user } = useAuth();

  const nameParts = (user?.name || "").trim().split(/\s+/);
  const initialFirstName = nameParts[0] || "";
  const initialLastName =
    nameParts.length > 1 ? nameParts[nameParts.length - 1] : "";
  const initialMiddleName =
    nameParts.length > 2 ? nameParts.slice(1, -1).join(" ") : "";

  const defaultDepartment =
    user?.role === "administrator"
      ? "IT Administration"
      : user?.role === "staff"
        ? "Staff Office"
        : "Computer Studies Department";

  const defaultPosition =
    user?.role === "administrator"
      ? "Administrator"
      : user?.role === "staff"
        ? "Staff"
        : "Professor";

  const defaultProfile: UserProfileData = {
    firstname: initialFirstName,
    middlename: initialMiddleName,
    lastname: initialLastName,
    email: user?.email || "",
    department: defaultDepartment,
    position: defaultPosition,
    phone: "",
    address: "",
    avatar_url: "",
    provider: "local",
  };

  const {
    data: storedProfile,
    setData: setProfile,
    reload: reloadProfile,
  } = useResource<UserProfileData>("/users/me/profile", defaultProfile);
  const { data: deptResources } = useResource<{ id: string; name: string }[]>(
    "/curriculum/departments?active=true",
    [],
  );
  const { data: prefs, setData: setPrefs } = useResource(
    "/users/me/preferences",
    defaultPreferences,
  );

  const profile = useMemo(() => {
    const p =
      storedProfile && !Array.isArray(storedProfile)
        ? storedProfile
        : defaultProfile;
    return {
      id: p.id,
      employee_id: p.employee_id,
      default_campus: p.default_campus,
      firstname: p.firstname || initialFirstName,
      middlename:
        p.middlename || (p.middlename === null ? "" : initialMiddleName),
      lastname: p.lastname || initialLastName,
      email: p.email || user?.email || "",
      department: p.department || defaultDepartment,
      position: p.position || defaultPosition,
      phone: p.phone || "",
      address: p.address || "",
      avatar_url: p.avatar_url || "",
      provider: p.provider || "local",
      status:
        p.status || (p.is_banned === true ? "Inactive" : "Active"),
      is_banned: p.is_banned,
      created_at: p.created_at,
    };
  }, [
    storedProfile,
    user,
    defaultDepartment,
    defaultPosition,
    initialFirstName,
    initialLastName,
    initialMiddleName,
  ]);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [showCropModal, setShowCropModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  // Success banner fades out on its own
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const setPref = async (k: keyof typeof prefs) => {
    const previous = prefs;
    const updated = { ...prefs, [k]: !prefs[k] };
    setPrefs(updated);
    setPrefsError(null);
    try {
      await saveResource("/users/me/preferences", updated, "PATCH");
    } catch {
      setPrefs(previous);
      setPrefsError("Couldn't save that change. Please try again.");
    }
  };

  const departmentOptions = useMemo(() => {
    const loaded =
      Array.isArray(deptResources) && deptResources.length > 0
        ? deptResources.map((d) => d.name)
        : [
            "Computer Studies Department",
            "Languages & Humanities Department",
            "Mathematics & Natural Sciences Department",
            "Business Administration Department",
            "Accountancy Department",
            "Criminal Justice Department",
            "Teacher Education Department",
            "Engineering Department",
            "IT Administration",
          ];
    if (profile.department && !loaded.includes(profile.department)) {
      return [profile.department, ...loaded];
    }
    return loaded;
  }, [deptResources, profile.department]);

  const { data: rankResources } = useResource<{ name: string }[]>(
    "/curriculum/ranks?active=true",
    [],
  );
  const { data: staffRoleResources } = useResource<{ name: string }[]>(
    "/staff/roles",
    [],
  );

  const roleOrRankOptions = useMemo(() => {
    const loaded =
      user?.role === "professor"
        ? Array.isArray(rankResources) && rankResources.length > 0
          ? rankResources.map((r) => r.name)
          : []
        : Array.isArray(staffRoleResources) && staffRoleResources.length > 0
          ? staffRoleResources.map((r) => r.name)
          : [];
    const merged = loaded.length > 0 ? loaded : [defaultPosition];
    if (profile.position && !merged.includes(profile.position)) {
      return [profile.position, ...merged];
    }
    return merged;
  }, [user?.role, rankResources, staffRoleResources, profile.position, defaultPosition]);

  const roleOrRankLabel = user?.role === "professor" ? "Academic Rank" : "Role";

  const modalData: ProfileModalData = useMemo(() => {
    return {
      id: profile.id || profile.employee_id || "ADM-0001",
      firstname: profile.firstname,
      middlename: profile.middlename || "",
      lastname: profile.lastname,
      email: profile.email,
      department: profile.department || "",
      defaultCampus: user.role === "professor" ? profile.default_campus : undefined,
      roleOrRank: profile.position || defaultPosition,
      status: profile.status || "Active",
      phone: profile.phone || "",
      address: profile.address || "",
      oauthConnected: profile.provider === "google",
    };
  }, [profile, defaultPosition, user.role]);

  const handleSaveProfile = async (updatedData: ProfileModalData) => {
    const patchPayload: Record<string, string | null> = {
      firstname: updatedData.firstname.trim(),
      middlename: updatedData.middlename?.trim() || null,
      lastname: updatedData.lastname.trim(),
      email: updatedData.email.trim().toLowerCase(),
      department: profile.department || null,
      phone: updatedData.phone?.trim() || null,
      address: updatedData.address?.trim() || null,
    };

    if (user.role === "professor" && updatedData.defaultCampus) {
      patchPayload.default_campus = updatedData.defaultCampus;
    }

    if (updatedData.password?.trim()) {
      patchPayload.password = updatedData.password.trim();
    }

    const res = await saveResource<UserProfileData>(
      "/users/me/profile",
      patchPayload,
      "PATCH",
    );

    setProfile({
      ...profile,
      ...res,
      firstname: updatedData.firstname.trim(),
      middlename: updatedData.middlename?.trim() || null,
      lastname: updatedData.lastname.trim(),
      email: updatedData.email.trim().toLowerCase(),
      department: updatedData.department?.trim() || profile.department,
      phone: updatedData.phone?.trim() || null,
      address: updatedData.address?.trim() || null,
    });

    try {
      for (const key of ["aris-desktop-user", "aris-user"]) {
        const raw = sessionStorage.getItem(key) || localStorage.getItem(key);
        if (raw) {
          const stored = JSON.parse(raw);
          stored.name = [
            updatedData.firstname.trim(),
            updatedData.middlename?.trim(),
            updatedData.lastname.trim(),
          ]
            .filter(Boolean)
            .join(" ");
          stored.email = updatedData.email.trim().toLowerCase();
          sessionStorage.setItem(key, JSON.stringify(stored));
          localStorage.setItem(key, JSON.stringify(stored));
        }
      }
      window.dispatchEvent(new Event("aris-user-updated"));
    } catch (err) {
      console.warn("Failed to update session storage:", err);
    }

    setEditModalOpen(false);
    setProfileMessage(null);
    setNotice(
      updatedData.password?.trim()
        ? "Profile and password updated."
        : "Profile updated.",
    );
    void reloadProfile();
  };

  const uploadPhoto = async (file: File) => {
    const form = new FormData();
    form.append("photo", file);
    try {
      const response = await saveResource<{ avatar_url: string }>(
        "/users/me/photo",
        form,
        "POST",
      );
      setProfile({ ...profile, avatar_url: response.avatar_url });
      setProfileMessage(null);
      setNotice("Profile photo updated.");
      try {
        for (const key of ["aris-desktop-user", "aris-user"]) {
          const raw = sessionStorage.getItem(key) || localStorage.getItem(key);
          if (raw) {
            const stored = JSON.parse(raw);
            stored.avatar_url = response.avatar_url;
            sessionStorage.setItem(key, JSON.stringify(stored));
            localStorage.setItem(key, JSON.stringify(stored));
          }
        }
        window.dispatchEvent(new Event("aris-user-updated"));
      } catch (err) {
        console.warn("Failed to update session storage:", err);
      }
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : "Unable to update photo.";
      setProfileMessage(message);
      throw new Error(message) as Error & { cause?: unknown };
    }
  };

  const fullName = [profile.firstname, profile.middlename, profile.lastname]
    .filter(Boolean)
    .join(" ");
  const memberDateStr = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      })
    : "Aug 2021";
  const isGoogle = profile.provider === "google";

  const missingItems = [
    ...(profile.phone ? [] : ["phone number"]),
    ...(profile.address ? [] : ["address"]),
    ...(profile.avatar_url ? [] : ["profile photo"]),
  ];
  const completenessLabel =
    missingItems.length === 0
      ? "Profile complete"
      : missingItems.length === 1
        ? `Add your ${missingItems[0]}`
        : `Complete your profile · ${missingItems.length} left`;
  const handleCompleteness = () => {
    if (missingItems.length === 1 && missingItems[0] === "profile photo") {
      photoInput.current?.click();
    } else if (missingItems.length > 0) {
      setEditModalOpen(true);
    }
  };

  return (
    <div className="flex flex-col gap-4 pb-2 lg:h-full lg:min-h-[600px] lg:pb-0">
      <PhotoCropModal
        isOpen={showCropModal}
        onClose={() => {
          setShowCropModal(false);
          setSelectedPhotoFile(null);
        }}
        imageFile={selectedPhotoFile}
        onCropAndUpload={uploadPhoto}
      />

      {/* Edit Profile Modal */}
      <ProfileDetailsModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        heading="User Profile"
        initialMode="edit"
        data={modalData}
        departmentOptions={departmentOptions}
        roleOrRankOptions={roleOrRankOptions}
        roleOrRankLabel={roleOrRankLabel}
        statusOptions={[
          { label: "Active", value: "Active" },
          { label: "On Leave", value: "On Leave" },
        ]}
        canEditDepartment={false}
        canEditRoleOrRank={false}
        canEditStatus={false}
        onSave={handleSaveProfile}
      />

      {/* profile hero */}
      <section
        className="relative flex-shrink-0 overflow-hidden rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage: [
            "radial-gradient(circle at 90% 0%, rgba(58,125,78,0.40), transparent 46%)",
            "radial-gradient(circle at 0% 120%, rgba(58,125,78,0.20), transparent 42%)",
          ].join(", "),
        }}
      >
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-5">
            <div className="relative flex-shrink-0">
              {profile.avatar_url ? (
                <img
                  src={
                    profile.avatar_url.startsWith("http")
                      ? profile.avatar_url
                      : `${getBaseUrl()}${profile.avatar_url}`
                  }
                  alt="Profile"
                  className="h-20 w-20 rounded-full object-cover ring-2 ring-white/20"
                />
              ) : (
                <div
                  className="flex h-20 w-20 items-center justify-center rounded-full text-[26px] font-semibold text-white ring-2 ring-white/20"
                  style={{ background: BRAND }}
                >
                  {(fullName || user?.name || "AD").slice(0, 2).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                aria-label="Change photo"
                title="Change photo"
                onClick={() => photoInput.current?.click()}
                className="absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white shadow-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
                style={{ color: "#2f7043" }}
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    setSelectedPhotoFile(file);
                    setShowCropModal(true);
                  }
                  event.target.value = "";
                }}
              />
            </div>

            <div className="min-w-0">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                style={{ color: BRAND_LIGHT }}
              >
                User settings
              </p>
              <h2 className="mt-1 truncate text-[24px] font-bold leading-tight tracking-tight text-white">
                {fullName || user?.name || defaultPosition}
              </h2>
              <p className="truncate text-[13.5px]" style={{ color: "#9fbba8" }}>
                {profile.email}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  profile.position || defaultPosition,
                  profile.department || defaultDepartment,
                  ...(isGoogle ? ["Google connected"] : []),
                ].map((chip, i) => (
                  <span
                    key={`${chip}-${i}`}
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium"
                    style={{
                      background: "rgba(255,255,255,0.06)",
                      border: "1px solid rgba(255,255,255,0.09)",
                      color: "#bcd5c4",
                    }}
                  >
                    {i === 0 && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: BRAND_LIGHT }}
                      />
                    )}
                    {chip}
                  </span>
                ))}
                {missingItems.length === 0 ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium"
                    style={{
                      background: "rgba(58,125,78,0.30)",
                      border: "1px solid rgba(143,212,168,0.30)",
                      color: "#bff0cf",
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {completenessLabel}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleCompleteness}
                    title={`Missing: ${missingItems.join(", ")}`}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                    style={{
                      background: "rgba(217,154,43,0.18)",
                      border: "1px solid rgba(217,154,43,0.35)",
                      color: "#f3cf8a",
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: "#d99a2b" }}
                    />
                    {completenessLabel}
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditModalOpen(true)}
            className="inline-flex h-10 flex-shrink-0 cursor-pointer items-center gap-2 self-start rounded-xl px-4 text-[13px] font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] sm:self-center"
            style={{
              background: BRAND,
              boxShadow: "0 8px 20px rgba(58,125,78,0.30)",
            }}
          >
            <Pencil className="h-4 w-4" />
            Edit information
          </button>
        </div>
      </section>

      {notice && (
        <p
          role="status"
          className="user-settings-status-panel flex flex-shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-[13px]"
          style={{
            background: "#eaf4ee",
            borderColor: "#d7ebdd",
            color: "#2f7043",
          }}
        >
          <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          {notice}
        </p>
      )}

      {profileMessage && (
        <p
          role="status"
          className="user-settings-status-panel flex-shrink-0 rounded-2xl border px-3.5 py-2.5 text-[13px]"
          style={{
            background: "#fbecec",
            borderColor: "#f2caca",
            color: "#c0392b",
          }}
        >
          {profileMessage}
        </p>
      )}

      {/* details and security notifs */}
      <div className="grid flex-1 grid-cols-1 gap-4 lg:min-h-0 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* Profile information */}
        <Card className="user-settings-content-card flex flex-col lg:min-h-0">
          <div>
            <p className="text-[15px] font-semibold" style={{ color: INK }}>
              Profile information
            </p>
            <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
              Your primary account and departmental information.
            </p>
          </div>

          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field
                label="First name"
                value={profile.firstname || "Not set"}
                empty={!profile.firstname}
              />
              <Field
                label="Middle name"
                value={profile.middlename || "Not provided"}
                empty={!profile.middlename}
              />
              <Field
                label="Last name"
                value={profile.lastname || "Not set"}
                empty={!profile.lastname}
              />
            </div>
            <div className={`grid grid-cols-1 gap-3 ${user.role === "professor" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
              <Field label="Email address" value={profile.email} />
              <Field
                label="Department"
                value={profile.department || "Unassigned"}
                empty={!profile.department}
              />
              {user.role === "professor" && (
                <Field
                  label="Default campus"
                  value={profile.default_campus || "Unassigned"}
                  empty={!profile.default_campus}
                />
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                label="Phone number"
                value={
                  profile.phone
                    ? formatPhilippinePhoneNumber(profile.phone)
                    : "Not provided"
                }
                empty={!profile.phone}
              />
              <Field
                label="Address"
                value={profile.address || "Not provided"}
                empty={!profile.address}
              />
            </div>
          </div>

          <div
            className="mt-auto border-t pt-4"
            style={{ borderColor: "#eef1ef" }}
          >
            <p
              className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: "#b6c3ba" }}
            >
              Account
            </p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="user-settings-account-item rounded-xl">
                <p className="text-[11.5px]" style={{ color: MUTED }}>
                  {roleOrRankLabel}
                </p>
                <p
                  className="mt-0.5 truncate text-[13.5px] font-semibold"
                  style={{ color: INK }}
                >
                  {profile.position || defaultPosition}
                </p>
              </div>
              <div className="user-settings-account-item rounded-xl">
                <p className="text-[11.5px]" style={{ color: MUTED }}>
                  Member since
                </p>
                <p
                  className="mt-0.5 text-[13.5px] font-semibold"
                  style={{ color: INK }}
                >
                  {memberDateStr}
                </p>
              </div>
              <div className="user-settings-account-item rounded-xl">
                <p className="text-[11.5px]" style={{ color: MUTED }}>
                  Sign-in method
                </p>
                <p
                  className="mt-0.5 text-[13.5px] font-semibold"
                  style={{ color: INK }}
                >
                  {isGoogle ? "Google" : "Password"}
                </p>
              </div>
              <div className="user-settings-account-item rounded-xl">
                <p className="text-[11.5px]" style={{ color: MUTED }}>
                  Status
                </p>
                <div className="mt-0.5">
                  <Badge
                    tone={profile.status === "Inactive" ? "red" : "green"}
                    dot
                  >
                    {profile.status || "Active"}
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* right column */}
        <div className="flex min-w-0 flex-col gap-4 lg:min-h-0">
          <Card className="user-settings-content-card">
            <div className="flex items-start gap-3">
              <span
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl"
                style={{ background: "#eaf4ee", color: "#2f7043" }}
              >
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold" style={{ color: INK }}>
                  Password &amp; security
                </p>
                <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                  Password protection is enabled.
                </p>
              </div>
            </div>
            <p
              className="user-settings-info-panel mt-3 rounded-xl px-3 py-2.5 text-[12.5px] leading-relaxed"
              style={{ background: "#f4f6f5", color: SOFT }}
            >
              Passwords use 8–15 characters with a capital letter, a number
              and a symbol.
            </p>
            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="mt-3 inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border bg-white px-3.5 text-[13px] font-medium transition-colors hover:bg-[#f7f9f8]"
              style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
            >
              <KeyRound className="h-4 w-4" />
              Change password
            </button>
          </Card>

          <Card className="user-settings-content-card flex flex-1 flex-col lg:min-h-0">
            <p className="text-[15px] font-semibold" style={{ color: INK }}>
              Notifications
            </p>
            <div className="mt-2 flex flex-1 flex-col">
              <Row title="Desktop notifications" desc="Show alerts in the app.">
                <Toggle
                  on={prefs.desktop}
                  onChange={() => void setPref("desktop")}
                />
              </Row>
              <Row
                title="Weekly digest"
                desc="A Monday summary of campus activity."
              >
                <Toggle on={prefs.weekly} onChange={() => void setPref("weekly")} />
              </Row>
              <Row
                title="Mentions only"
                desc="Only notify when directly mentioned."
              >
                <Toggle
                  on={prefs.mentions}
                  onChange={() => void setPref("mentions")}
                />
              </Row>
            </div>
            {prefsError && (
              <p
                role="alert"
                className="user-settings-status-panel mt-3 rounded-xl border px-3 py-2 text-[12.5px]"
                style={{
                  background: "#fbecec",
                  borderColor: "#f2caca",
                  color: "#c0392b",
                }}
              >
                {prefsError}
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
