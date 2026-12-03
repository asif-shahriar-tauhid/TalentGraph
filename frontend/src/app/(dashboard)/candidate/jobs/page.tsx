import { ArrowLeft, BriefcaseBusiness } from "lucide-react";
import Link from "next/link";

export default function CandidateJobsPage() {
  return (
    <main className="min-w-0 space-y-5 overflow-x-clip">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
          Candidate / Opportunities
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
          Explore verified jobs
        </h1>
      </header>

      <section
        aria-labelledby="job-discovery-title"
        className="flex min-w-0 flex-col items-center rounded-xl border border-zinc-200 bg-white px-5 py-10 text-center dark:border-white/10 dark:bg-[#121417]"
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
          <BriefcaseBusiness aria-hidden="true" className="size-5" />
        </span>
        <h2
          className="mt-4 text-base font-semibold text-zinc-950 dark:text-white"
          id="job-discovery-title"
        >
          Job discovery is not available yet
        </h2>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          Verified job listings will appear here when candidate job discovery is
          available. You can still review your submitted applications.
        </p>
        <Link
          className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1A1D22]"
          href="/candidate/applications"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          View applications
        </Link>
      </section>
    </main>
  );
}
