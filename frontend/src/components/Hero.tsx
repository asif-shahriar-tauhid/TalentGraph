import { ArrowRight, BadgeCheck, ChevronDown } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { HeroHeading } from "@/components/HeroHeading";
import { ThemedShinyText } from "@/components/ui/shiny-text";
import { SpecularLink } from "@/components/ui/specular-button";

const proofCards = [
  {
    name: "Arif Rahman",
    role: "Senior Go Engineer",
    initials: "AR",
    avatar: "bg-[#F97316]",
    quote: "Where is the commit proof for high-throughput concurrency?",
    position: "top-[5%] left-[8.5%] 2xl:left-[10.5%]",
    baseRotate: "-3.5deg",
    floatVariant: "hero-float-card-a",
    floatDuration: "6.4s",
    floatDelay: "-0.9s",
    floatY: "10px",
    floatX: "5px",
    floatR: "0.75deg",
  },
  {
    name: "Sarah Jenkins",
    role: "Lead Tech Recruiter",
    initials: "SJ",
    avatar: "bg-[#818CF8]",
    quote: "How do custom deterministic skill weights total 100%?",
    position: "top-[5%] right-[8.5%] 2xl:right-[10.5%]",
    baseRotate: "3.5deg",
    floatVariant: "hero-float-card-b",
    floatDuration: "7.3s",
    floatDelay: "-2.6s",
    floatY: "12px",
    floatX: "-5px",
    floatR: "-0.8deg",
  },
  {
    name: "Nusrat Jahan",
    role: "Full-Stack Dev",
    initials: "NJ",
    avatar: "bg-[#EC4899]",
    quote: "Verified AST syntax analysis & zero black-box scoring.",
    position: "top-[38%] left-0 2xl:left-[0.5%]",
    baseRotate: "-1.5deg",
    floatVariant: "hero-float-card-b",
    floatDuration: "8.2s",
    floatDelay: "-4.1s",
    floatY: "9px",
    floatX: "4px",
    floatR: "-0.65deg",
  },
  {
    name: "Zack Kass",
    role: "VP of Engineering",
    initials: "ZK",
    avatar: "bg-[#A855F7]",
    quote: "Show exact commit permalinks and AST line ranges.",
    position: "top-[38%] right-0 2xl:right-[0.5%]",
    baseRotate: "1.5deg",
    floatVariant: "hero-float-card-a",
    floatDuration: "5.7s",
    floatDelay: "-1.7s",
    floatY: "13px",
    floatX: "-4px",
    floatR: "0.9deg",
  },
  {
    name: "Tanvir Hasan",
    role: "ML Systems Engineer",
    initials: "TH",
    avatar: "bg-[#14B8A6]",
    quote: "Which PyTorch repo benchmarks match the senior job weight?",
    position: "bottom-[11%] left-[8.5%] 2xl:left-[10.5%]",
    baseRotate: "3.5deg",
    floatVariant: "hero-float-card-a",
    floatDuration: "7.9s",
    floatDelay: "-5.3s",
    floatY: "11px",
    floatX: "6px",
    floatR: "0.7deg",
  },
  {
    name: "Dr. Elisa Song",
    role: "CTO, CloudScale",
    initials: "ES",
    avatar: "bg-[#3B82F6]",
    quote: "How do mobile proctoring snapshots ensure human integrity?",
    position: "bottom-[11%] right-[8.5%] 2xl:right-[10.5%]",
    baseRotate: "-3.5deg",
    floatVariant: "hero-float-card-b",
    floatDuration: "6.8s",
    floatDelay: "-3.2s",
    floatY: "10px",
    floatX: "-5px",
    floatR: "-0.85deg",
  },
] as const;

type ProofCardItem = (typeof proofCards)[number];

function getFloatStyle(card: ProofCardItem): CSSProperties {
  return {
    "--float-duration": card.floatDuration,
    "--float-delay": card.floatDelay,
    "--float-y-desktop": card.floatY,
    "--float-x-desktop": card.floatX,
    "--float-r-desktop": card.floatR,
    "--base-rotate-desktop": card.baseRotate,
  } as CSSProperties;
}

function ProofCard({ card }: { card: ProofCardItem }) {
  return (
    <div
      className={`hero-float-card ${card.floatVariant} min-w-0`}
      style={getFloatStyle(card)}
    >
      <article className="hero-float-card-inner min-w-0 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-2xl backdrop-blur-md transition-[border-color,box-shadow,transform] duration-300 ease-out hover:border-slate-300 dark:border-white/10 dark:bg-[#111215]/95 dark:hover:border-white/20">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`flex size-8 shrink-0 items-center justify-center rounded-full ${card.avatar} text-xs font-bold text-zinc-950 dark:text-white`}
          >
            {card.initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="break-words text-xs font-semibold text-slate-900 dark:text-white">{card.name}</span>
              <BadgeCheck aria-label="Verified" className="size-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
            </div>
            <p className="break-words text-xs text-slate-600 dark:text-zinc-400">{card.role}</p>
          </div>
        </div>
        <p className="mt-2 break-words text-[13px] leading-snug text-slate-600 dark:text-zinc-300">
          &ldquo;{card.quote}&rdquo;
        </p>
      </article>
    </div>
  );
}

export function Hero() {
  return (
    <div className="contents">
      <section
        aria-labelledby="hero-title"
        className="relative isolate flex min-h-[calc(100svh-4rem)] flex-col justify-center overflow-hidden bg-[#FAFAFA] px-4 py-4 text-center text-slate-950 transition-colors duration-200 dark:bg-[#08090A] dark:text-white sm:px-6 lg:px-8"
        id="about"
      >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_42%,rgba(249,115,22,0.12),transparent_58%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[17%] top-[23%] -z-10 size-40 rounded-full bg-orange-500/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[18%] top-[53%] -z-10 size-52 rounded-full bg-violet-500/5 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[12%] left-[42%] -z-10 size-36 rounded-full bg-sky-500/5 blur-3xl"
      />

      <div className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col items-center justify-center">
        <div className="relative z-20 mx-auto flex w-full max-w-[520px] flex-col items-center px-0 text-center sm:px-4 xl:max-w-[540px] 2xl:max-w-[580px]">
          <p className="mb-5 inline-flex max-w-full items-center rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-4 py-2 text-xs font-semibold tracking-wide text-orange-800 dark:text-[#FDBA74]">
            <ThemedShinyText delay={2.4} speed={2.6} tone="accent">
              Evidence-based technical recruitment
            </ThemedShinyText>
          </p>
          <HeroHeading />
          <p className="mx-auto mt-5 max-w-full text-base leading-relaxed text-slate-600 dark:text-zinc-300 sm:text-lg">
            TalentGraph connects candidate claims with CV, selected GitHub
            repositories, and technical assessment evidence&mdash;delivering
            transparent, verifiable job fit without black-box scores.
          </p>
          <div className="mt-6 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <SpecularLink
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-3 text-base font-semibold text-[#18181B] shadow-lg shadow-[#F97316]/20 hover:bg-[#FB923C]"
              href="/register"
              tone="orange"
            >
              Get Started
              <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
            </SpecularLink>
            <SpecularLink
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-base font-semibold text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1A1D22]"
              href="#evidence"
              tone="outline"
            >
              See How It Works
            </SpecularLink>
          </div>
        </div>

        <div
          aria-label="Verified proof conversations"
          className="relative z-20 mx-auto mt-10 grid w-full max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:hidden"
        >
          {proofCards.map((card) => (
            <ProofCard card={card} key={card.name} />
          ))}
        </div>

        <div
          aria-label="Verified proof conversations"
          className="pointer-events-none absolute inset-0 hidden xl:block"
        >
          <div
            aria-hidden="true"
            className="absolute left-[12%] top-[25%] h-36 w-[min(22rem,30%)] rotate-[-5deg] rounded-2xl border border-slate-200 bg-slate-300/20 opacity-30 blur-sm dark:border-white/10 dark:bg-[#111215]/40"
          />
          <div
            aria-hidden="true"
            className="absolute right-[13%] top-[35%] h-36 w-[min(22rem,30%)] rotate-[4deg] rounded-2xl border border-slate-200 bg-slate-300/20 opacity-25 blur-sm dark:border-white/10 dark:bg-[#111215]/40"
          />
          <div
            aria-hidden="true"
            className="absolute left-[34%] top-[78%] h-36 w-[min(22rem,30%)] rotate-[-2deg] rounded-2xl border border-slate-200 bg-slate-300/20 opacity-20 blur-sm dark:border-white/10 dark:bg-[#111215]/35"
          />
          {proofCards.map((card) => (
            <div
              className={`pointer-events-auto absolute w-[235px] 2xl:w-[255px] ${card.position}`}
              key={card.name}
            >
              <ProofCard card={card} />
            </div>
          ))}
        </div>
      </div>

      <Link
        className="mx-auto inline-flex shrink-0 items-center gap-2 pt-6 text-xs font-semibold tracking-[0.18em] text-slate-600 transition-colors hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white xl:pt-0"
        href="#evidence"
      >
        EXPLORE PROVENANCE METHODOLOGY
        <ChevronDown aria-hidden="true" className="size-4 animate-bounce" />
      </Link>
      </section>
    </div>
  );
}
