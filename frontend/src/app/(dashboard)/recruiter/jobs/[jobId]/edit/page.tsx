import JobEditWeightsView from "@/components/recruiter/JobEditWeightsView";

export default async function EditRecruiterJobPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <JobEditWeightsView jobId={jobId} />;
}
