import CandidateComparisonView from "@/components/recruiter/CandidateComparisonView";

export default async function CandidateComparisonPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;

  return <CandidateComparisonView jobId={jobId} />;
}
