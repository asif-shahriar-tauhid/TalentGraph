import Link from "next/link";

const candidatePlans = [
  {
    name: "Candidate Free",
    price: "৳0",
    cadence: "forever",
    description:
      "Verified GitHub SkillGraph evidence (3 syncs/month), ATS CV Builder (3 AI generations/month), unlimited job applications, and employer-sponsored assessments.",
  },
  {
    name: "Candidate Premium",
    price: "৳299",
    cadence: "per month",
    description:
      "Expanded monthly quotas: 20 GitHub repository syncs and 6 AI ATS CV generations per month (30-day prepaid cycle via bKash).",
  },
];

const recruiterPlans = [
  {
    name: "Recruiter Starter",
    price: "৳2,000",
    cadence: "per month",
    description: "Foundational hiring tools for small engineering teams.",
    features: [
      "Up to 2 concurrent active jobs (soft limit)",
      "AI Quiz Generator (up to 20 questions per assessment)",
      "30-day prepaid cycle via bKash",
    ],
  },
  {
    name: "Recruiter Growth",
    price: "৳5,000",
    cadence: "per month",
    description: "Higher-throughput candidate evaluation for scaling teams.",
    features: [
      "Up to 10 concurrent active jobs (soft limit)",
      "AI Quiz Generator (up to 20 questions per assessment)",
      "30-day prepaid cycle via bKash",
    ],
  },
  {
    name: "Pay Per Job Campaign",
    price: "৳2,500",
    cadence: "per opening",
    description: "A one-time hiring campaign without a recurring subscription.",
    features: [
      "1 job opening campaign credit (60-day window)",
      "AI Quiz Generator (up to 20 questions per assessment)",
      "One-time prepaid credit via bKash",
    ],
  },
];

export default function PricingPage() {
  return (
    <main className="min-h-[calc(100svh-4rem)] min-w-0 overflow-x-clip bg-zinc-50 px-4 py-12 text-zinc-950 dark:bg-[#0B0C0E] dark:text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-12">
        <header className="mx-auto max-w-2xl space-y-3 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700 dark:text-orange-300">
            Transparent plans
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Pricing for candidates and hiring teams
          </h1>
          <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 sm:text-base">
            Candidate payments never affect SkillGraph scores or recruiter
            visibility. Employer-required assessments remain free for candidates.
          </p>
        </header>

        <section aria-labelledby="candidate-plans-title" className="space-y-5">
          <h2
            className="text-xl font-semibold tracking-tight"
            id="candidate-plans-title"
          >
            Candidate plans
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {candidatePlans.map((plan) => (
              <article
                className="flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#141518]"
                key={plan.name}
              >
                <h3 className="text-base font-semibold">{plan.name}</h3>
                <p className="mt-3 text-3xl font-bold tracking-tight">
                  {plan.price}
                  <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-400">
                    {plan.cadence}
                  </span>
                </p>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {plan.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="recruiter-plans-title" className="space-y-5">
          <div className="space-y-1.5">
            <h2
              className="text-xl font-semibold tracking-tight"
              id="recruiter-plans-title"
            >
              Recruiter plans
            </h2>
            <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              Free recruiter workspaces include AI Quiz Generator (up to 10
              questions per assessment). Paid plans unlock up to 20
              AI-generated questions per assessment.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {recruiterPlans.map((plan) => (
              <article
                className="flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#141518]"
                key={plan.name}
              >
                <h3 className="text-base font-semibold">{plan.name}</h3>
                <p className="mt-3 text-3xl font-bold tracking-tight">
                  {plan.price}
                  <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-400">
                    {plan.cadence}
                  </span>
                </p>
                <p className="mt-3 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {plan.description}
                </p>
                <ul className="mt-4 flex-1 space-y-2 border-t border-zinc-200 pt-4 text-xs text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                  {plan.features.map((feature) => (
                    <li className="flex items-start gap-2" key={feature}>
                      <span
                        aria-hidden="true"
                        className="mt-1 size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                      />
                      <span className="min-w-0 break-words">{feature}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <div className="text-center">
          <Link
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-orange-500 px-6 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-orange-400"
            href="/register"
          >
            Choose an account type
          </Link>
        </div>
      </div>
    </main>
  );
}
