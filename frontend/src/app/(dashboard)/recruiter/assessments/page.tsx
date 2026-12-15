import { LoaderCircle } from "lucide-react";
import { Suspense } from "react";
import RecruiterAssessmentsHubView from "@/components/recruiter/RecruiterAssessmentsHubView";

function AssessmentsHubFallback() {
  return (
    <div className="mx-auto flex min-h-[320px] w-full max-w-[1440px] items-center justify-center rounded-xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#121417]">
      <div className="flex flex-col items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
        <LoaderCircle className="size-6 animate-spin text-[#F97316]" />
        <span>Loading assessment reviews...</span>
      </div>
    </div>
  );
}

export default function AssessmentsPage() {
  return (
    <Suspense fallback={<AssessmentsHubFallback />}>
      <RecruiterAssessmentsHubView />
    </Suspense>
  );
}
