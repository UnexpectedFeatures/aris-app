import { useState, useEffect, useRef } from "react";
import { Eye, EyeOff, Loader2, Pencil, User, X } from "lucide-react";
import { isPasswordValid } from "@/components/PasswordField";

export type ProfileModalData = {
  id?: string;
  firstname: string;
  middlename?: string | null;
  lastname: string;
  email: string;
  department?: string;
  roleOrRank?: string;
  status?: string;
  phone?: string;
  address?: string;
  oauthConnected?: boolean;
  password?: string;
};

export type ProfileDetailsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  heading: string;
  initialMode?: "view" | "edit";
  data: ProfileModalData | null;
  departmentOptions?: string[];
  roleOrRankOptions?: string[];
  roleOrRankLabel?: string;
  statusOptions?: { label: string; value: string }[];
  canEditDepartment?: boolean;
  canEditRoleOrRank?: boolean;
  canEditStatus?: boolean;
  onSave?: (updatedData: ProfileModalData) => Promise<void>;
};

/* Shared field styles. min-w-0 + truncate keep long values inside the box. */
const FIELD = "h-11 w-full min-w-0 rounded-xl border px-3 text-[13px] outline-none transition-colors truncate";
const FIELD_VIEW = `${FIELD} border-[#e2e8e4] bg-[#fafbfa] text-[#334237]`;
const FIELD_EDIT = `${FIELD} border-[#d6ded8] bg-white text-[#111c14] focus:border-[#3a7d4e] focus:ring-4 focus:ring-[#3a7d4e]/10`;
const LABEL = "mb-1 block pl-0.5 text-[12px] font-medium text-[#536258]";
const NAME_ALLOWED_CHARACTERS = /[^a-zA-ZÀ-ÖØ-öø-ÿ' -]/g;
const NAME_INVALID_CHARACTERS = /[^a-zA-ZÀ-ÖØ-öø-ÿ' -]/;
const PHONE_ALLOWED_CHARACTERS = /\D/g;
const PHILIPPINE_MOBILE_NUMBER = /^639\d{9}$/;

function normalizePhilippinePhoneNumber(phone?: string) {
  const digits = (phone || "").replace(PHONE_ALLOWED_CHARACTERS, "");
  if (!digits) return "";
  if (digits.startsWith("63")) return digits;
  return `63${digits.startsWith("0") ? digits.slice(1) : digits}`;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8fa394]">
        {title}
      </p>
      {children}
    </div>
  );
}

export default function ProfileDetailsModal({
  isOpen,
  onClose,
  heading,
  initialMode = "view",
  data,
  departmentOptions = [],
  roleOrRankOptions = [],
  roleOrRankLabel = "Role",
  statusOptions = [
    { label: "Active", value: "Active" },
    { label: "Deactivated", value: "Deactivated" },
  ],
  canEditDepartment = true,
  canEditRoleOrRank = true,
  canEditStatus = true,
  onSave,
}: ProfileDetailsModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  const [isEditing, setIsEditing] = useState(initialMode === "edit");
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState<ProfileModalData>({
    firstname: "",
    middlename: "",
    lastname: "",
    email: "",
    department: "",
    roleOrRank: "",
    status: "Active",
    phone: "",
    address: "",
    password: "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sync state when data or open state changes
  useEffect(() => {
    if (isOpen && data) {
      setIsEditing(initialMode === "edit");
      setFormData({
        id: data.id,
        firstname: data.firstname || "",
        middlename: data.middlename || "",
        lastname: data.lastname || "",
        email: data.email || "",
        department: data.department || "",
        roleOrRank: data.roleOrRank || "",
        status: data.status || "Active",
        phone:
          data.phone === "Not provided"
            ? ""
            : normalizePhilippinePhoneNumber(data.phone),
        address: data.address === "Not provided" ? "" : (data.address || ""),
        oauthConnected: data.oauthConnected ?? false,
        password: "",
      });
      setShowPassword(false);
      setSaveError(null);
    }
  }, [isOpen, data, initialMode]);

  // Lock body scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const main = overlayRef.current?.closest("main");
    if (!main) return;

    const previousOverflow = main.style.overflow;
    main.style.overflow = "hidden";
    return () => {
      main.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen || !data) return null;

  const fullName = [formData.firstname, formData.middlename, formData.lastname]
    .filter(Boolean)
    .join(" ") || "Unnamed";
  const initials =
    `${formData.firstname[0] || ""}${formData.lastname[0] || ""}`.toUpperCase() || "?";

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSave) return;
    if (
      !formData.firstname.trim() ||
      !formData.lastname.trim() ||
      NAME_INVALID_CHARACTERS.test(formData.firstname) ||
      NAME_INVALID_CHARACTERS.test(formData.middlename || "") ||
      NAME_INVALID_CHARACTERS.test(formData.lastname)
    ) {
      NAME_ALLOWED_CHARACTERS.lastIndex = 0;
      setSaveError("Names may contain letters, spaces, apostrophes, and hyphens only.");
      return;
    }
    const phone = formData.phone?.trim() || "";
    if (phone && !PHILIPPINE_MOBILE_NUMBER.test(phone)) {
      setSaveError("Enter a valid mobile phone number.");
      return;
    }
    NAME_ALLOWED_CHARACTERS.lastIndex = 0;
    if (formData.password && !isPasswordValid(formData.password)) {
      setSaveError("Password needs 8–15 characters with a capital letter, a number, and a symbol.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(formData);
      setIsEditing(false);
      setFormData((prev) => ({ ...prev, password: "" }));
      setShowPassword(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save profile changes.");
    } finally {
      setSaving(false);
    }
  };

  const fieldClass = isEditing ? FIELD_EDIT : FIELD_VIEW;

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm sm:p-6"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[640px] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl sm:max-h-[calc(100dvh-3rem)]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b px-6 py-4 sm:px-8 sm:py-5" style={{ borderColor: "#f0f2f0" }}>
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee] text-[#2f7043]">
              {isEditing ? <Pencil className="h-[18px] w-[18px]" /> : <User className="h-[18px] w-[18px]" />}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-bold tracking-tight text-[#111c14]">
                {isEditing ? `Edit ${heading.replace(/ ID$/i, "")}` : heading}
              </h2>
              <p className="text-[12px] text-[#8fa394]">
                {isEditing ? "Update your details below, then save." : "Account and profile information."}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#718076] transition-colors hover:bg-[#f4f6f5] hover:text-[#111c14]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col">
          {/* Scrolling body */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden overscroll-contain px-6 py-5 sm:px-8">
            {/* name banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f4f6f5] p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#3a7d4e] text-[15px] font-semibold text-white">
                  {initials}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#8fa394]">Profile name</p>
                  <p className="break-words text-[17px] font-semibold leading-tight text-[#111c14]">{fullName}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-full bg-[#eaf4ee] px-3 py-1 text-[11px] font-semibold text-[#2f7043]">
                  {formData.roleOrRank || "Member"}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                    formData.status === "Active"
                      ? "bg-[#eaf4ee] text-[#2f7043]"
                      : "bg-[#f0f2f0] text-[#5a6b5e]"
                  }`}
                >
                  {formData.status}
                </span>
              </div>
            </div>

            {saveError && (
              <div role="alert" className="rounded-2xl border border-[#f2caca] bg-[#fbecec] px-3.5 py-2.5 text-[12.5px] text-[#c0392b]">
                {saveError}
              </div>
            )}

            {/* name */}
            <Section title="Name">
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3 [&>*]:min-w-0">
                <div>
                  <label className={LABEL}>First Name {isEditing && <span className="text-red-500">*</span>}</label>
                  <input
                    required={isEditing}
                    readOnly={!isEditing}
                    value={formData.firstname}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        firstname: e.target.value.replace(NAME_ALLOWED_CHARACTERS, ""),
                      })
                    }
                    maxLength={100}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={LABEL}>Middle Name</label>
                  <input
                    readOnly={!isEditing}
                    placeholder={isEditing ? "Optional" : "Not provided"}
                    value={isEditing ? (formData.middlename || "") : (formData.middlename || "Not provided")}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        middlename: e.target.value.replace(NAME_ALLOWED_CHARACTERS, ""),
                      })
                    }
                    maxLength={100}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={LABEL}>Last Name {isEditing && <span className="text-red-500">*</span>}</label>
                  <input
                    required={isEditing}
                    readOnly={!isEditing}
                    value={formData.lastname}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        lastname: e.target.value.replace(NAME_ALLOWED_CHARACTERS, ""),
                      })
                    }
                    maxLength={100}
                    className={fieldClass}
                  />
                </div>
              </div>
            </Section>

            {/* contact */}
            <Section title="Contact">
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <label className={LABEL}>Email Address {isEditing && <span className="text-red-500">*</span>}</label>
                  <input
                    type="email"
                    required={isEditing}
                    readOnly={!isEditing}
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={LABEL}>Phone</label>
                  <div className="relative">
                    {(isEditing || formData.phone) && (
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-[#536258]">
                        +63
                      </span>
                    )}
                    <input
                      readOnly={!isEditing}
                      type="tel"
                      placeholder={isEditing ? "9XX XXX XXXX" : "Not provided"}
                      value={
                        isEditing || formData.phone
                          ? (formData.phone || "").replace(/^63/, "")
                          : "Not provided"
                      }
                      onChange={(e) => {
                        const digits = e.target.value
                          .replace(PHONE_ALLOWED_CHARACTERS, "")
                          .slice(0, 10);
                        setFormData({
                          ...formData,
                          phone: digits ? `63${digits}` : "",
                        });
                      }}
                      maxLength={10}
                      inputMode="numeric"
                      className={`${fieldClass} ${isEditing || formData.phone ? "pl-12" : ""}`}
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL}>Address</label>
                  <input
                    readOnly={!isEditing}
                    type="text"
                    placeholder={isEditing ? "e.g. 123 University Ave, Manila" : "Not provided"}
                    value={isEditing ? (formData.address || "") : (formData.address || "Not provided")}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className={fieldClass}
                  />
                </div>
              </div>
            </Section>

            {/* account */}
            <Section title="Account">
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <label className={LABEL}>Department</label>
                  {isEditing && canEditDepartment && departmentOptions.length > 0 ? (
                    <select
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      className={FIELD_EDIT}
                    >
                      <option value="">Unassigned</option>
                      {departmentOptions.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled
                      value={formData.department || "Unassigned"}
                      className={`${FIELD_VIEW} cursor-not-allowed`}
                    />
                  )}
                </div>

                <div>
                  <label className={LABEL}>{roleOrRankLabel}</label>
                  {isEditing && canEditRoleOrRank && roleOrRankOptions.length > 0 ? (
                    <select
                      value={formData.roleOrRank}
                      onChange={(e) => setFormData({ ...formData, roleOrRank: e.target.value })}
                      className={FIELD_EDIT}
                    >
                      {roleOrRankOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled
                      value={formData.roleOrRank || "None"}
                      className={`${FIELD_VIEW} cursor-not-allowed`}
                    />
                  )}
                </div>

                <div>
                  <label className={LABEL}>Status</label>
                  {isEditing && canEditStatus && statusOptions.length > 0 ? (
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      className={FIELD_EDIT}
                    >
                      {statusOptions.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled
                      value={formData.status || "Active"}
                      className={`${FIELD_VIEW} cursor-not-allowed`}
                    />
                  )}
                </div>

                <div>
                  <label className={LABEL}>OAuth Account</label>
                  <div className="flex h-11 items-center rounded-xl border border-[#e2e8e4] bg-[#fafbfa] px-3 text-[13px] text-[#334237]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${formData.oauthConnected ? "bg-[#3a7d4e]" : "bg-gray-400"}`} />
                      <span className="truncate">{formData.oauthConnected ? "Connected via Google" : "Not connected"}</span>
                    </span>
                  </div>
                </div>
              </div>
            </Section>

            {/* security */}
            <Section title="Security">
              <label htmlFor="profile-password" className={LABEL}>
                Password {isEditing && <span className="text-[11px] font-normal text-[#8fa394]">(leave blank to keep existing)</span>}
              </label>
              {isEditing ? (
                <div>
                  <div className="relative">
                    <input
                      id="profile-password"
                      type={showPassword ? "text" : "password"}
                      maxLength={15}
                      autoComplete="new-password"
                      placeholder="Leave blank to keep current password"
                      value={formData.password || ""}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className={`${FIELD_EDIT} pr-11 ${
                        formData.password && !isPasswordValid(formData.password)
                          ? "border-red-300 focus:border-red-500 focus:ring-red-500/10"
                          : ""
                      }`}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[#8fa394] transition-colors hover:text-[#2f7043]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p
                    className={`mt-1.5 pl-0.5 text-[11.5px] ${
                      formData.password && !isPasswordValid(formData.password)
                        ? "text-red-600"
                        : "text-[#8fa394]"
                    }`}
                  >
                    {formData.password
                      ? isPasswordValid(formData.password)
                        ? "Password meets requirements."
                        : "Must be 8–15 characters with a capital letter, a number, and a symbol."
                      : "Leave blank to keep current password, or enter 8–15 characters with a capital letter, a number, and a symbol."}
                  </p>
                </div>
              ) : (
                <div>
                  <input
                    id="profile-password"
                    type="password"
                    disabled
                    placeholder="••••••••"
                    autoComplete="new-password"
                    className={`${FIELD_VIEW} cursor-not-allowed placeholder:text-[#8fa394]`}
                  />
                  <p className="mt-1.5 pl-0.5 text-[11.5px] text-[#8fa394]">
                    {formData.oauthConnected
                      ? "Account connected via Google. You can set a password in edit mode to allow password sign-in."
                      : "Password is set. Click Edit Profile to change it."}
                  </p>
                </div>
              )}
            </Section>
          </div>

          {/* Footer (fixed) */}
          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t px-6 py-4 sm:px-8" style={{ borderColor: "#f0f2f0" }}>
            {isEditing ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (initialMode === "edit") {
                      onClose();
                    } else {
                      setIsEditing(false);
                      setSaveError(null);
                      setFormData((prev) => ({ ...prev, password: "" }));
                      setShowPassword(false);
                    }
                  }}
                  className="h-10 cursor-pointer rounded-xl border border-[#e2e8e4] bg-white px-4 text-[13px] font-medium text-[#3d4a41] transition-colors hover:bg-[#f7f9f8] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#3a7d4e] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#2f7043] disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ boxShadow: "0 6px 16px rgba(58,125,78,0.25)" }}
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {saving ? "Saving changes..." : "Save Changes"}
                </button>
              </>
            ) : (
              <>
                {onSave && (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#3a7d4e] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#2f7043]"
                    style={{ boxShadow: "0 6px 16px rgba(58,125,78,0.25)" }}
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 cursor-pointer rounded-xl border border-[#e2e8e4] bg-white px-4 text-[13px] font-medium text-[#3d4a41] transition-colors hover:bg-[#f7f9f8]"
                >
                  Close
                </button>
              </>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}