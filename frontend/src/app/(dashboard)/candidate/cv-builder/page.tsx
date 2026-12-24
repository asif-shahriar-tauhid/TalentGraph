import type { Metadata } from "next";
import { CvBuilderView } from "@/components/candidate/cv-builder/CvBuilderView";

export const metadata: Metadata = {
  title: "ATS CV Builder | TalentGraph",
  description:
    "Build a clean, score-free, ATS-ready CV from your TalentGraph profile, synced GitHub repositories, and custom links.",
};

export default function CandidateCvBuilderPage() {
  return <CvBuilderView />;
}
