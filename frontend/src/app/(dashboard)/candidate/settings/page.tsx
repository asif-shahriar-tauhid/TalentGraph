import type { Metadata } from "next";
import { CandidateSettingsView } from "@/components/candidate/CandidateSettingsView";

export const metadata: Metadata = {
  title: "Settings | TalentGraph",
};

export default function CandidateSettingsPage() {
  return <CandidateSettingsView />;
}
