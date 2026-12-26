"use client";

import {
  Camera,
  Download,
  KeyRound,
  LoaderCircle,
  Save,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import {
  useChangePassword,
  useDeleteMyAccount,
  useDeleteProfileImage,
  useGetMyPersonalData,
  useMyCompany,
  useUpdateProfile,
  useUploadProfileImage,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import { useTheme, type Theme } from "@/providers/themeProvider";

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";
const inputClass =
  "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white";
const secondaryBtnClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]";

export default function RecruiterSettingsView() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: personalDataRes } = useGetMyPersonalData(Boolean(user));
  const { mutate: updateProfile, isPending: isUpdatingProfile } =
    useUpdateProfile();
  const { mutate: uploadAvatar, isPending: isUploadingAvatar } =
    useUploadProfileImage();
  const { mutate: deleteAvatar, isPending: isDeletingAvatar } =
    useDeleteProfileImage();
  const { mutate: changePassword, isPending: isChangingPassword } =
    useChangePassword();
  const { mutate: deleteAccount, isPending: isDeletingAccount } =
    useDeleteMyAccount();

  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [passwords, setPasswords] = useState({
    current: "",
    next: "",
    confirm: "",
  });
  const [passwordError, setPasswordError] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const displayName = nameOverride ?? user?.name ?? "";
  const company = companyRes?.data ?? user?.recruiterProfile?.company;
  const isPasswordlessOAuth =
    user?.hasPassword === false ||
    (user?.hasPassword === undefined &&
      (user?.authProvider === "GOOGLE" || user?.authProvider === "GITHUB"));
  const isGoogleOAuthAccount =
    user?.authProvider === "GOOGLE" || Boolean(user?.googleId);

  const handleProfileSave = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (displayName.trim().length < 2) return;
    updateProfile(
      { name: displayName.trim() },
      { onSuccess: () => setNameOverride(null) },
    );
  };

  const handlePasswordUpdate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!passwords.current || !passwords.next || !passwords.confirm) {
      setPasswordError("Complete all password fields.");
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setPasswordError("");
    changePassword(
      { oldPassword: passwords.current, newPassword: passwords.next },
      {
        onSuccess: () => setPasswords({ current: "", next: "", confirm: "" }),
      },
    );
  };

  const handleDownloadData = () => {
    const payload = personalDataRes?.data ?? user;
    if (!payload) return;
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "talentgraph-recruiter-personal-data.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1100px] space-y-6 overflow-x-clip">
      <header className="border-b border-slate-200 pb-4 dark:border-white/10">
        <p className="font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
          RECRUITER / SETTINGS
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[#090D16] dark:text-white">
          Recruiter Account &amp; Security Settings
        </h1>
      </header>

      <section
        className={`${panelClass} space-y-4`}
        data-tour="recruiter-settings-panel"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
          <UserRound className="size-5 text-[#F97316]" />
          <h2 className="text-base font-bold">Profile &amp; Identity</h2>
        </div>

        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
          <div className="flex w-full max-w-[168px] shrink-0 flex-col gap-2.5 sm:w-40">
            <div
              data-testid="recruiter-photo-frame"
              className="relative aspect-square w-full overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] shadow-sm dark:border-white/10 dark:bg-[#0B0C0E]"
            >
              <UserAvatar
                name={displayName}
                imageUrl={user?.imageUrl}
                size="fill"
                shape="rounded"
                sizes="168px"
                className="rounded-none border-0 text-3xl"
              />
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Upload recruiter profile image"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) uploadAvatar(file);
                e.currentTarget.value = "";
              }}
            />
            <div
              data-testid="recruiter-photo-actions"
              className="grid w-full grid-cols-2 gap-1.5"
            >
              <button
                type="button"
                disabled={isUploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className={`${secondaryBtnClass} min-h-8 w-full px-2 py-1 ${
                  user?.imageUrl ? "" : "col-span-2"
                }`}
              >
                <Camera className="size-3.5 shrink-0" />
                {isUploadingAvatar ? "Uploading..." : "Photo"}
              </button>
              {user?.imageUrl && (
                <button
                  type="button"
                  disabled={isDeletingAvatar}
                  onClick={() => deleteAvatar()}
                  className="inline-flex min-h-8 w-full items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-red-300 dark:hover:bg-red-950/40"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-[#090D16] dark:text-white">
              {displayName}
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              PNG, JPG, or WebP portrait photo shown across your recruiter workspace, sidebar, and team directory.
            </p>
          </div>
        </div>

        <form onSubmit={handleProfileSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Full Name
              </label>
              <input
                className={inputClass}
                value={displayName}
                onChange={(e) => setNameOverride(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Account Email
              </label>
              <input
                className={`${inputClass} opacity-75`}
                value={user?.email ?? ""}
                readOnly
              />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-white/10">
            <span className="text-xs text-slate-600 dark:text-zinc-400">
              Company: <strong>{company?.name || "Unlinked"}</strong> (
              {company?.verificationStatus || "N/A"}) ·{" "}
              <Link
                href="/recruiter/company"
                className="text-[#F97316] hover:underline"
              >
                Manage company
              </Link>
            </span>
            <button
              type="submit"
              disabled={isUpdatingProfile || displayName.trim().length < 2}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] disabled:opacity-50"
            >
              {isUpdatingProfile ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              Save Name
            </button>
          </div>
        </form>
      </section>

      <section className={`${panelClass} space-y-4`}>
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
          <KeyRound className="size-5 text-[#F97316]" />
          <h2 className="text-base font-bold">Password &amp; Security</h2>
        </div>

        {isPasswordlessOAuth ? (
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-sm text-[#090D16] dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-200">
            <p className="font-semibold">
              {isGoogleOAuthAccount
                ? "Signed in with Google OAuth (no local password)"
                : "Signed in with OAuth (no local password)"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              {isGoogleOAuthAccount
                ? "Your recruiter account authenticates with Google. Manage sign-in security from your Google Account."
                : "Your account authenticates through your connected identity provider and does not use a local password."}
            </p>
          </div>
        ) : (
          <form onSubmit={handlePasswordUpdate} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="password"
                className={inputClass}
                placeholder="Current password"
                value={passwords.current}
                onChange={(e) =>
                  setPasswords((p) => ({ ...p, current: e.target.value }))
                }
              />
              <input
                type="password"
                className={inputClass}
                placeholder="New password"
                value={passwords.next}
                onChange={(e) =>
                  setPasswords((p) => ({ ...p, next: e.target.value }))
                }
              />
              <input
                type="password"
                className={inputClass}
                placeholder="Confirm new password"
                value={passwords.confirm}
                onChange={(e) =>
                  setPasswords((p) => ({ ...p, confirm: e.target.value }))
                }
              />
            </div>
            {passwordError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {passwordError}
              </p>
            )}
            <button
              type="submit"
              disabled={isChangingPassword}
              className={secondaryBtnClass}
            >
              {isChangingPassword ? "Updating..." : "Update Password"}
            </button>
          </form>
        )}
      </section>

      <section className={`${panelClass} space-y-4`}>
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
          <ShieldCheck className="size-5 text-[#F97316]" />
          <h2 className="text-base font-bold">Theme &amp; Data Governance</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["dark", "light", "system"] as Theme[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTheme(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                theme === mode
                  ? "bg-[#F97316] text-[#18181B]"
                  : "border border-slate-300 bg-white text-slate-800 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-200"
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
          <button
            type="button"
            onClick={handleDownloadData}
            className={secondaryBtnClass}
          >
            <Download className="size-4" />
            Export My Personal Data
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/15"
            >
              <Trash2 className="size-4" />
              Delete Account
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${inputClass} w-56`}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Reason (optional)"
              />
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() =>
                  deleteAccount(
                    deleteReason.trim()
                      ? { reason: deleteReason.trim() }
                      : undefined,
                  )
                }
                className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isDeletingAccount ? "Deleting..." : "Confirm Delete"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
