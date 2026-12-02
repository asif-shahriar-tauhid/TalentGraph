import { JobDetailsApplicationView } from "@/components/candidate/JobDetailsApplicationView";

export default async function CandidateJobDetailsPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;

  return <JobDetailsApplicationView key={jobId} jobId={jobId} />;
}
