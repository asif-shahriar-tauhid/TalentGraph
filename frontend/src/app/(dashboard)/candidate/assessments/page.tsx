import type { Metadata } from "next";
import { CandidateAssessmentsView } from "@/components/candidate/CandidateAssessmentsView";

export const metadata: Metadata = {
  title: "Assessment Center | TalentGraph",
};

export default function CandidateAssessmentsPage() {
  return <CandidateAssessmentsView />;
}
