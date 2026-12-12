import AssessmentReviewView from "@/components/recruiter/AssessmentReviewView";

export default async function AssessmentReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ assessmentId: string }>;
  searchParams: Promise<{ templateId?: string }>;
}) {
  const { assessmentId } = await params;
  const { templateId } = await searchParams;
  return (
    <AssessmentReviewView
      attemptId={assessmentId}
      key={assessmentId}
      templateId={templateId}
    />
  );
}
