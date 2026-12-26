import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AssessmentTemplateForm, {
  type AssessmentTemplateFormJobContext,
} from "@/components/recruiter/AssessmentTemplateForm";
import type {
  AiGeneratedMcqQuestion,
  AiGenerateQuestionsResponse,
  AiQuizLimitsResponse,
  AssessmentTemplateItem,
} from "@/types";
import { wrapApiResponse } from "../helpers/portalFixtures";

const apiMocks = vi.hoisted(() => ({
  getAiQuizLimits: vi.fn(),
  generateAiAssessmentQuestions: vi.fn(),
  createAssessmentTemplate: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));

vi.mock("@/api/assessment.api", () => ({
  getAiQuizLimits: apiMocks.getAiQuizLimits,
  generateAiAssessmentQuestions: apiMocks.generateAiAssessmentQuestions,
  createAssessmentTemplate: apiMocks.createAssessmentTemplate,
}));

vi.mock("@/components/ui/goey-toaster", () => ({
  gooeyToast: toastMocks,
}));

function buildLimits(
  overrides: Partial<AiQuizLimitsResponse> = {},
): AiQuizLimitsResponse {
  return {
    subscriptionTier: "FREE",
    isPaidTier: false,
    maxQuestions: 10,
    freeTierMaxQuestions: 10,
    paidTierMaxQuestions: 20,
    defaultMarksPerQuestion: 1,
    defaultTimeLimitSecs: 60,
    ...overrides,
  };
}

function buildGeneratedQuestion(
  index: number,
  marks = 2,
  timeLimitSecs = 45,
): AiGeneratedMcqQuestion {
  return {
    text: `AI Question ${index}: How does TypeScript narrowing work?`,
    timeLimitSecs,
    options: [
      { text: `Correct option for Q${index}`, marks },
      { text: `Distractor A for Q${index}`, marks: 0 },
      { text: `Distractor B for Q${index}`, marks: 0 },
      { text: `Distractor C for Q${index}`, marks: 0 },
    ],
  };
}

function buildGeneratedResponse(
  questions: AiGeneratedMcqQuestion[],
  limits: AiQuizLimitsResponse,
): AiGenerateQuestionsResponse {
  return {
    questions,
    meta: {
      subscriptionTier: limits.subscriptionTier,
      isPaidTier: limits.isPaidTier,
      maxQuestions: limits.maxQuestions,
      requestedCount: questions.length,
      generatedCount: questions.length,
      difficulty: "HARD",
      marksPerQuestion: questions[0]?.options[0]?.marks ?? 1,
      provider: "gemini",
      model: "gemini-test",
    },
  };
}

function renderForm(jobContext?: AssessmentTemplateFormJobContext) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const onCreated = vi.fn();

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AssessmentTemplateForm jobContext={jobContext} onCreated={onCreated} />
    </QueryClientProvider>,
  );

  return { ...utils, onCreated };
}

describe("AssessmentTemplateForm + AiQuizGeneratorPanel", () => {
  const sampleJobContext: AssessmentTemplateFormJobContext = {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Backend TypeScript Engineer",
    skills: ["TypeScript", "Node.js", "PostgreSQL"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getAiQuizLimits.mockResolvedValue(wrapApiResponse(buildLimits()));
    apiMocks.createAssessmentTemplate.mockResolvedValue(
      wrapApiResponse({
        id: "tpl-created-1",
        title: "Backend AI Quiz",
        description: "",
        overallDurationSecs: 90,
        startsAt: "2099-05-01T10:00:00.000Z",
        endsAt: "2099-05-01T10:01:30.000Z",
        questions: [],
      } satisfies AssessmentTemplateItem),
    );
  });

  it("shows Free Plan cap, billing upgrade link, locked pills, and blocks submitting 11 questions", async () => {
    const user = userEvent.setup();
    renderForm(sampleJobContext);

    await user.click(
      screen.getByRole("button", { name: /generate with ai/i }),
    );

    expect(apiMocks.getAiQuizLimits).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(/Free Plan · Up to 10 AI questions/i),
    ).toBeInTheDocument();

    const upgradeLink = screen.getByRole("link", {
      name: /upgrade for up to 20 questions/i,
    });
    expect(upgradeLink).toHaveAttribute("href", "/recruiter/billing");

    expect(screen.getByRole("button", { name: "15" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "20" })).toBeDisabled();

    await user.click(screen.getByLabelText(/quiz topic & requirements/i));
    await user.paste("TypeScript generics and Node.js REST API security");

    const countInput = screen.getByLabelText(/questions \(1–10\)/i);
    await user.clear(countInput);
    await user.type(countInput, "11");

    expect(
      screen.getByText(/Free plan allows up to 10 AI questions per request/i),
    ).toBeInTheDocument();

    const generateButton = screen.getByRole("button", {
      name: /^generate questions$/i,
    });
    expect(generateButton).toBeDisabled();
    expect(apiMocks.generateAiAssessmentQuestions).not.toHaveBeenCalled();
  });

  it("shows Paid Plan badge on STARTER tier and allows generating 20 questions", async () => {
    const user = userEvent.setup();
    const paidLimits = buildLimits({
      subscriptionTier: "STARTER",
      isPaidTier: true,
      maxQuestions: 20,
    });
    apiMocks.getAiQuizLimits.mockResolvedValue(wrapApiResponse(paidLimits));
    apiMocks.generateAiAssessmentQuestions.mockResolvedValue(
      wrapApiResponse(
        buildGeneratedResponse(
          Array.from({ length: 20 }, (_, i) =>
            buildGeneratedQuestion(i + 1, 1, 60),
          ),
          paidLimits,
        ),
      ),
    );

    renderForm(sampleJobContext);

    await user.click(
      screen.getByRole("button", { name: /generate with ai/i }),
    );

    expect(
      await screen.findByText(/Paid Plan · Up to 20 AI questions/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /upgrade for up to 20 questions/i }),
    ).not.toBeInTheDocument();

    const pill20 = screen.getByRole("button", { name: "20" });
    expect(pill20).toBeEnabled();
    await user.click(pill20);

    await user.click(screen.getByLabelText(/quiz topic & requirements/i));
    await user.paste(
      "Senior TypeScript, Node.js, and PostgreSQL architecture screening",
    );

    await user.click(
      screen.getByRole("button", { name: /^generate questions$/i }),
    );

    await waitFor(() => {
      expect(apiMocks.generateAiAssessmentQuestions).toHaveBeenCalledWith({
        prompt:
          "Senior TypeScript, Node.js, and PostgreSQL architecture screening",
        questionCount: 20,
        difficulty: "MIXED",
        marksPerQuestion: 1,
        defaultTimeLimitSecs: 60,
        jobId: sampleJobContext.id,
      });
    });

    expect(
      await screen.findByText(/20 AI questions added below/i),
    ).toBeInTheDocument();
    expect(screen.getByText("MCQ Questions (20)")).toBeInTheDocument();
  });

  it("populates prompt from jobContext when clicking Fill from Job Skills", async () => {
    const user = userEvent.setup();
    renderForm(sampleJobContext);

    await user.click(
      screen.getByRole("button", { name: /generate with ai/i }),
    );
    await screen.findByText(/Free Plan · Up to 10 AI questions/i);

    await user.click(
      screen.getByRole("button", { name: /fill from job skills/i }),
    );

    const promptInput = screen.getByLabelText(
      /quiz topic & requirements/i,
    ) as HTMLTextAreaElement;
    expect(promptInput.value).toContain("Backend TypeScript Engineer");
    expect(promptInput.value).toContain("TypeScript, Node.js, PostgreSQL");
  });

  it("generates questions with 4 options, highlights correct answer, allows editing, and saves updated question", async () => {
    const user = userEvent.setup();
    const freeLimits = buildLimits();
    apiMocks.getAiQuizLimits.mockResolvedValue(wrapApiResponse(freeLimits));
    apiMocks.generateAiAssessmentQuestions.mockResolvedValue(
      wrapApiResponse(
        buildGeneratedResponse(
          [
            buildGeneratedQuestion(1, 2, 45),
            buildGeneratedQuestion(2, 2, 45),
          ],
          freeLimits,
        ),
      ),
    );

    const { onCreated } = renderForm(sampleJobContext);

    await user.click(
      screen.getByRole("button", { name: /generate with ai/i }),
    );
    await screen.findByText(/Free Plan · Up to 10 AI questions/i);

    await user.click(screen.getByLabelText(/quiz topic & requirements/i));
    await user.paste("TypeScript narrowing and database query optimization");

    const countInput = screen.getByLabelText(/questions \(1–10\)/i);
    await user.clear(countInput);
    await user.type(countInput, "2");

    await user.selectOptions(screen.getByLabelText(/difficulty/i), "HARD");

    const marksInput = screen.getByLabelText(/marks \/ correct option/i);
    await user.clear(marksInput);
    await user.type(marksInput, "2");

    const timeInput = screen.getByLabelText(/time \/ question \(sec\)/i);
    await user.clear(timeInput);
    await user.type(timeInput, "45");

    await user.click(
      screen.getByRole("button", { name: /^generate questions$/i }),
    );

    await waitFor(() => {
      expect(apiMocks.generateAiAssessmentQuestions).toHaveBeenCalledWith({
        prompt: "TypeScript narrowing and database query optimization",
        questionCount: 2,
        difficulty: "HARD",
        marksPerQuestion: 2,
        defaultTimeLimitSecs: 45,
        jobId: sampleJobContext.id,
      });
    });

    expect(
      await screen.findByText(/2 AI questions added below/i),
    ).toBeInTheDocument();
    expect(screen.getByText("MCQ Questions (2)")).toBeInTheDocument();
    expect(screen.getAllByText("Correct Answer")).toHaveLength(2);
    expect(toastMocks.success).toHaveBeenCalledWith(
      "Questions Generated",
      expect.objectContaining({
        description: "Generated 2 questions — review and edit before saving.",
      }),
    );

    // Edit Question 1 prompt before saving
    const q1Input = screen.getByDisplayValue(
      "AI Question 1: How does TypeScript narrowing work?",
    );
    await user.clear(q1Input);
    await user.click(q1Input);
    await user.paste("Edited Question 1: Explain discriminated unions.");

    await user.click(screen.getByLabelText(/assessment title/i));
    await user.paste("Backend AI Quiz");
    await user.type(
      screen.getByLabelText(/mandatory start date/i),
      "2099-05-01T10:00",
    );

    await user.click(
      screen.getByRole("button", { name: /create assessment/i }),
    );

    await waitFor(() => {
      expect(apiMocks.createAssessmentTemplate).toHaveBeenCalledTimes(1);
    });

    const submitted = apiMocks.createAssessmentTemplate.mock.calls[0][0];
    expect(submitted.title).toBe("Backend AI Quiz");
    expect(submitted.questions).toHaveLength(2);
    expect(submitted.questions[0]).toEqual({
      text: "Edited Question 1: Explain discriminated unions.",
      timeLimitSecs: 45,
      options: [
        { text: "Correct option for Q1", marks: 2 },
        { text: "Distractor A for Q1", marks: 0 },
        { text: "Distractor B for Q1", marks: 0 },
        { text: "Distractor C for Q1", marks: 0 },
      ],
    });
    expect(submitted.questions[1].options).toHaveLength(4);
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("omits jobId when jobContext.id is 'draft' and supports Append mode for existing questions", async () => {
    const user = userEvent.setup();
    const freeLimits = buildLimits();
    apiMocks.getAiQuizLimits.mockResolvedValue(wrapApiResponse(freeLimits));
    apiMocks.generateAiAssessmentQuestions.mockResolvedValue(
      wrapApiResponse(
        buildGeneratedResponse([buildGeneratedQuestion(1, 1, 60)], freeLimits),
      ),
    );

    renderForm({
      id: "draft",
      title: "Frontend Engineer",
      skills: ["React", "TypeScript"],
    });

    // Write an existing question so the Replace / Append toggle appears
    await user.click(screen.getByLabelText(/question prompt/i));
    await user.paste("Existing manual question about hooks?");

    await user.click(
      screen.getByRole("button", { name: /generate with ai/i }),
    );
    await screen.findByText(/Free Plan · Up to 10 AI questions/i);

    await user.click(
      screen.getByRole("radio", { name: /append to list/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /fill from job skills/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /^generate questions$/i }),
    );

    await waitFor(() => {
      expect(apiMocks.generateAiAssessmentQuestions).toHaveBeenCalledTimes(1);
    });

    const payload = apiMocks.generateAiAssessmentQuestions.mock.calls[0][0];
    expect(payload).not.toHaveProperty("jobId");

    expect(await screen.findByText("MCQ Questions (2)")).toBeInTheDocument();
    expect(
      screen.getByDisplayValue("Existing manual question about hooks?"),
    ).toBeInTheDocument();
    expect(
      screen.getByDisplayValue(
        "AI Question 1: How does TypeScript narrowing work?",
      ),
    ).toBeInTheDocument();
  });
});
