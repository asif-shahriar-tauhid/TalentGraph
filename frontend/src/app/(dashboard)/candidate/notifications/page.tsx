import type { Metadata } from "next";
import { CandidateNotificationsView } from "@/components/candidate/CandidateNotificationsView";

export const metadata: Metadata = {
  title: "Notifications | TalentGraph",
};

export default function CandidateNotificationsPage() {
  return <CandidateNotificationsView />;
}
