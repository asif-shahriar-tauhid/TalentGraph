import type { Metadata } from "next";
import { CandidateApplicationsView } from "@/components/candidate/CandidateApplicationsView";

export const metadata: Metadata = {
  title: "Applications | TalentGraph",
};

export default function CandidateApplicationsPage() {
  return <CandidateApplicationsView />;
}
