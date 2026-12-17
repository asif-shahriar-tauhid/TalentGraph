"use client";

import { Download, Info, Smartphone } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { gooeyToast } from "@/components/ui/goey-toaster";

const MOBILE_APP_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_MOBILE_APP_DOWNLOAD_URL?.trim() || "#";

const COMING_SOON_MESSAGE =
  "Coming soon — GitHub release download link will be added shortly.";

export function CandidateAssessmentsView() {
  const [showComingSoon, setShowComingSoon] = useState(false);
  const isPlaceholderUrl =
    !MOBILE_APP_DOWNLOAD_URL || MOBILE_APP_DOWNLOAD_URL === "#";

  const handleDownloadClick = (event: MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => {
    if (!isPlaceholderUrl) return;
    event.preventDefault();
    setShowComingSoon(true);
    gooeyToast.info("Mobile App Download", {
      description: COMING_SOON_MESSAGE,
    });
  };

  return (
    <div className="flex min-h-[calc(100svh-8rem)] w-full min-w-0 items-center justify-center overflow-x-clip px-2 py-6 sm:px-4">
      <section
        aria-labelledby="mobile-assessment-title"
        className="w-full max-w-xl min-w-0 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-white/10 dark:bg-[#121417] sm:p-10"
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
            {isPlaceholderUrl ? (
              <button
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-2.5 text-sm font-semibold text-[#18181B] shadow-md shadow-[#F97316]/20 transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#121417] sm:w-auto"
                onClick={handleDownloadClick}
                type="button"
              >
                <Download aria-hidden="true" className="size-4 shrink-0" />
                <span>Download Mobile App</span>
              </button>
            ) : (
              <a
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-2.5 text-sm font-semibold text-[#18181B] shadow-md shadow-[#F97316]/20 transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#121417] sm:w-auto"
                href={MOBILE_APP_DOWNLOAD_URL}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Download aria-hidden="true" className="size-4 shrink-0" />
                <span>Download Mobile App</span>
              </a>
            )}
          </div>

          {showComingSoon && (
            <div
              aria-live="polite"
              className="mt-5 flex w-full max-w-md items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-left text-xs font-medium leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
              role="status"
            >
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{COMING_SOON_MESSAGE}</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
