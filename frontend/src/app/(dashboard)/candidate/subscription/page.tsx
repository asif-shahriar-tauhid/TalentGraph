import { Suspense } from "react";
import type { Metadata } from "next";
import { CandidateSubscriptionView } from "@/components/candidate/CandidateSubscriptionView";

export const metadata: Metadata = {
  title: "Subscription & Entitlements | TalentGraph",
};

export default function CandidateSubscriptionPage() {
  return (
    <Suspense fallback={null}>
      <CandidateSubscriptionView />
    </Suspense>
  );
}
