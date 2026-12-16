"use client";

import {
  Camera,
  CreditCard,
  GitBranch,
  Info,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useAuth } from "@/providers/authProvider";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useTheme, type Theme } from "@/providers/themeProvider";

const approvedPlans = [
  {
    name: "Candidate Free",
    price: "৳0",
    cadence: "Forever",
    scope: "Core skill graph, CV verification, up to 3 GitHub syncs/month",
  },
  {
    name: "Candidate Premium",
    price: "৳299",
    cadence: "/ month",
    scope: "Extended analytics and priority processing (never alters job match rank)",
  },
  {
    name: "Recruiter Starter",
    price: "৳2,000",
    cadence: "/ month",
    scope: "Entry corporate hiring tier for verified companies",
  },
  {
    name: "Recruiter Growth",
    price: "৳5,000",
    cadence: "/ month",
    scope: "Expanded hiring desk capacity and multi-recruiter workflows",
  },
  {
    name: "Pay Per Job",
    price: "৳2,500",
    cadence: "/ campaign",
    scope: "Single verified job opening campaign",
  },
] as const;

const themeChoices: Array<{
  id: Theme;
  label: string;
  description: string;
  icon: typeof Moon;
}> = [
  {
    id: "dark",
    label: "Dark Mode",
    description: "Default TalentGraph surface (#0B0C0E / #121417)",
    icon: Moon,
  },
  {
    id: "light",
    label: "Light Mode",
    description: "High-contrast daylight surface (#FFFFFF / #F8FAFC)",
    icon: Sun,
  },
  {
    id: "system",
    label: "System",
    description: "Match operating system color scheme",
    icon: Palette,
  },
];

export default function AdminSettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>Admin</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-[#D4621A]">
              Platform Settings
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
            Platform Governance &amp; Policy Settings
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
            Canonical v1.3 platform policy parameters, quota rules, BDT plan
            reference, and administrator display preferences.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300">
          <ShieldCheck
            aria-hidden="true"
            className="size-3.5 text-emerald-700 dark:text-emerald-400"
          />
          Spec v1.3 Policy Reference
        </span>
      </header>

      <div
        role="status"
        className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950 dark:border-[#44301B] dark:bg-[#211910] dark:text-[#F4D6BF]"
      >
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>
          Policy constants below reflect the active TalentGraph v1.3 governance
          specification. Live backend configuration mutation endpoints will be
          connected in Phase 2.
        </p>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <CreditCard
                  aria-hidden="true"
                  className="size-4 text-[#D4621A]"
                />
                <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                  Approved BDT Plan Catalog
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                Web-only checkout · Signed webhooks
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-mono text-xs uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:text-zinc-400">
                    <th className="py-2.5 pr-4 font-semibold">Plan</th>
                    <th className="px-3 py-2.5 font-semibold">BDT Price</th>
                    <th className="py-2.5 pl-3 font-semibold">Policy Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                  {approvedPlans.map((plan) => (
                    <tr key={plan.name}>
                      <td className="py-3 pr-4 font-medium text-[#090D16] dark:text-white">
                        {plan.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold text-[#090D16] dark:text-white">
                        {plan.price}{" "}
                        <span className="font-normal text-slate-500 dark:text-zinc-400">
                          {plan.cadence}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-slate-600 dark:text-zinc-400">
                        {plan.scope}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
              <div className="flex items-center gap-2">
                <GitBranch
                  aria-hidden="true"
                  className="size-4 text-[#D4621A]"
                />
                <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                  GitHub Sync Quota Policy
                </h2>
              </div>
              <p className="mt-3 font-mono text-xl font-bold text-[#090D16] dark:text-white">
                3 syncs / month
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Resets monthly in <span className="font-mono">Asia/Dhaka</span>{" "}
                (UTC+6). Server-enforced per candidate account.
              </p>
            </article>

            <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
              <div className="flex items-center gap-2">
                <Camera aria-hidden="true" className="size-4 text-[#D4621A]" />
                <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                  Mobile Assessment Integrity
                </h2>
              </div>
              <p className="mt-3 font-mono text-xl font-bold text-[#090D16] dark:text-white">
                5 fixed snapshots
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Front-camera snapshots are captured strictly for manual human
                review. Automatic AI bans are prohibited.
              </p>
            </article>
          </section>
        </div>

        <aside className="min-w-0 space-y-6 xl:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
            <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
              Administrator Account
            </h2>
            <div className="mt-3 flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.06] dark:bg-[#0B0C0E]">
              <UserAvatar
                name={user?.name}
                imageUrl={user?.imageUrl}
                size="xl"
                shape="rounded"
                className="size-14"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#090D16] dark:text-white">
                  {user?.name ?? "System Administrator"}
                </p>
                <p className="truncate font-mono text-xs text-slate-500 dark:text-zinc-400">
                  {user?.email ?? "—"}
                </p>
              </div>
            </div>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/[0.06]">
                <dt className="text-slate-500 dark:text-zinc-400">Name</dt>
                <dd className="font-medium text-[#090D16] dark:text-white">
                  {user?.name ?? "System Administrator"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/[0.06]">
                <dt className="text-slate-500 dark:text-zinc-400">Email</dt>
                <dd className="truncate font-mono text-[#090D16] dark:text-white">
                  {user?.email ?? "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-zinc-400">Role</dt>
                <dd className="rounded border border-orange-300 bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#B94F0B] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-[#FB923C]">
                  {user?.role ?? "SYSTEM_ADMIN"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-center gap-2">
              <Palette aria-hidden="true" className="size-4 text-[#D4621A]" />
              <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Workspace Theme
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              Dark mode is the platform default; high-contrast light mode is
              supported across all governance views.
            </p>
            <div className="mt-4 space-y-2">
              {themeChoices.map(({ id, label, description, icon: Icon }) => {
                const selected = theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTheme(id)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? "border-[#F97316] bg-orange-50/70 dark:bg-[#1E1915]"
                        : "border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#16181D] dark:hover:bg-[#1D2026]"
                    }`}
                  >
                    <Icon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-[#D4621A]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-[#090D16] dark:text-white">
                        {label}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-600 dark:text-zinc-400">
                        {description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
