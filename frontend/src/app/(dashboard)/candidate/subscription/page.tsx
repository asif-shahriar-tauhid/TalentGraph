import type { Metadata } from "next";
import { CandidateSubscriptionView } from "@/components/candidate/CandidateSubscriptionView";

export const metadata: Metadata = {
  title: "Subscription & Entitlements | TalentGraph",
};

export default function CandidateSubscriptionPage() {
  return <CandidateSubscriptionView />;
}
