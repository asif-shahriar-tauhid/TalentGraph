import { z } from "zod";
import { normalizeRepoUrl } from "./github.helpers";

// Only identity + intent are accepted from the client. Stars/languages/dependencies/commit dates
// are fetched from GitHub (or filled by the sync worker) so evidence can never be forged.
const repoItemSchema = z.object({
  repoName: z.string().trim().min(1, "Repository name is required").max(100),
  repoUrl: z
    .string()
    .trim()
    .refine((v) => normalizeRepoUrl(v) !== null, {
      message: "Repository URL must look like https://github.com/<owner>/<repo>",
    })
    .transform((v) => normalizeRepoUrl(v) as string),
  isSelected: z.boolean(),
});

const selectRepositoriesZodSchema = z
  .object({
    repositories: z
      .array(repoItemSchema)
      .min(1, "At least one repository must be selected or provided.")
      .max(50, "You can update at most 50 repositories at once."),
  })
  .or(
    repoItemSchema.transform((item) => ({
      repositories: [item],
    })),
  );

export const GithubValidation = {
  selectRepositoriesZodSchema,
};
