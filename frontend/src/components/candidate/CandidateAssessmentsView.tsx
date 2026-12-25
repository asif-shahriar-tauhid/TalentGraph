"use client";

import { Download, Smartphone } from "lucide-react";

const MOBILE_APP_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_MOBILE_APP_DOWNLOAD_URL?.trim() ||
  "https://github.com/asif-shahriar-tauhid/TalentGraph/releases/tag/v1.0%2C1";

export function CandidateAssessmentsView() {
  return (
    <div className="flex min-h-[calc(100svh-8rem)] w-full min-w-0 items-center justify-center overflow-x-clip px-2 py-6 sm:px-4">
      <section
        aria-labelledby="mobile-assessment-title"
        className="w-full max-w-xl min-w-0 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-white/10 dark:bg-[#121417] sm:p-10"
        data-tour="candidate-assessments-hub"
      >
        <div className="flex min-w-0 flex-col items-center">
          <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-[#F97316]/30 bg-[#F97316]/10 text-[#E85D04] dark:text-[#F97316]">
            <Smartphone aria-hidden="true" className="size-7" />
          </div>

          <span className="mt-5 inline-flex max-w-full items-center rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-3 py-1 text-xs font-semibold tracking-wide text-[#B94F0B] dark:text-[#FDBA74]">
            TalentGraph Mobile App
          </span>

          <h1
            className="mt-4 break-words text-2xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-3xl"
            id="mobile-assessment-title"
          >
            Take Assessments on the TalentGraph Mobile App
          </h1>

          <p className="mt-3 max-w-md break-words text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            All technical assessments must be opened and completed inside the
            TalentGraph Mobile App. If you have not installed the app yet, use
            the download button below to get started.
          </p>

          <div className="mt-7 flex w-full justify-center">
            <a
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-2.5 text-sm font-semibold text-[#18181B] shadow-md shadow-[#F97316]/20 transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#121417] sm:w-auto"
              data-tour="candidate-mobile-apk-download"
              download="TalentGraph.apk"
              href={MOBILE_APP_DOWNLOAD_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              <Download aria-hidden="true" className="size-4 shrink-0" />
              <span>Download Mobile App</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
