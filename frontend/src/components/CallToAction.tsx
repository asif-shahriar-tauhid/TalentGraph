import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { ThemedMaskedHeading } from "@/components/ui/masked-heading";
import { PillActionLink } from "@/components/ui/pill-nav";

export function CallToAction() {
  return (
    <section
      aria-labelledby="final-cta-title"
      className="scroll-mt-24 bg-[#F1F5F9] px-4 pt-4 pb-5 transition-colors duration-200 dark:bg-[#0B0C0E] sm:px-6 lg:px-8 lg:pt-5 lg:pb-6 w-full min-h-[46vh] flex flex-col justify-center mt-24"
      id="cta-section"
    >
      <div className="relative isolate mx-auto w-full min-w-0 max-w-[1440px] overflow-hidden rounded-2xl border border-slate-200 bg-white py-12 pl-5 pr-14 transition-colors duration-200 dark:border-white/10 dark:bg-[#090A0C] sm:py-12 sm:pl-10 sm:pr-36 md:p-12 lg:p-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 -z-10 flex items-stretch gap-1.5 overflow-hidden sm:gap-2.5 lg:gap-3 xl:gap-4"
        >
          <span className="hidden rounded-xl bg-gradient-to-r from-transparent via-[#9A4215]/45 to-[#D96B27]/90 xl:block xl:w-12" />
          <span className="hidden rounded-xl bg-gradient-to-r from-transparent via-[#9A4215]/45 to-[#D96B27]/90 lg:block lg:w-10 xl:w-16" />
          <span className="hidden rounded-xl bg-gradient-to-r from-transparent via-[#9A4215]/45 to-[#D96B27]/90 md:block md:w-10 lg:w-16 xl:w-24" />
          <span className="w-4 rounded-xl bg-gradient-to-r from-transparent via-[#9A4215]/45 to-[#D96B27]/90 sm:w-10 md:w-16 lg:w-24 xl:w-36" />
          <span className="w-6 rounded-xl bg-gradient-to-r from-transparent via-[#9A4215]/45 to-[#D96B27]/90 sm:w-16 md:w-24 lg:w-32 xl:w-48" />
        </div>
        <div className="relative z-10 w-full min-w-0 md:max-w-[440px] lg:max-w-lg xl:max-w-xl">
          <h2
            className="font-serif text-3xl font-medium leading-[1.1] tracking-tight text-slate-950 dark:text-white lg:text-[38px]"
            id="final-cta-title"
          >
            <ThemedMaskedHeading
              className="-mb-[0.18em] pb-[0.18em]"
              drift={14}
              duration={1.05}
              fillScale={1.25}
              parallax={18}
              reveal="rise"
              stagger={0.07}
              tag="span"
              text="Ready to move beyond"
              tone="heading"
              trigger="view"
            />
            <ThemedMaskedHeading
              className="-mb-[0.18em] pb-[0.18em] pr-[0.12em] font-serif italic text-orange-700 dark:text-[#FDBA74]"
              delay={0.22}
              drift={14}
              duration={1.05}
              fillScale={1.25}
              parallax={18}
              reveal="rise"
              stagger={0.07}
              tag="span"
              text="unverified CV claims?"
              tone="accent"
              trigger="view"
            />
          </h2>
          <p className="mt-2.5 w-full max-w-lg break-words text-sm leading-relaxed text-slate-700 dark:text-zinc-300 xl:max-w-xl lg:text-[15px]">
            Join engineering leaders and software developers relying on
            verifiable commits, AST syntax analysis, and grounded technical
            proof without black-box scores.
          </p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <PillActionLink
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F97316] px-4 py-3 text-base font-semibold text-[#17120F] shadow-lg shadow-[#F97316]/25 sm:w-auto sm:px-6"
              href="/register"
              tone="primary"
            >
              Create Candidate Account
              <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
            </PillActionLink>
            <PillActionLink
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 dark:border-white/15 dark:bg-[#121417] dark:text-white sm:w-auto sm:px-6"
              href="/pricing"
              tone="outline"
            >
              <BriefcaseBusiness aria-hidden="true" className="size-5 shrink-0" />
              Post Verified Jobs
            </PillActionLink>
          </div>
        </div>
      </div>
    </section>
  );
}

