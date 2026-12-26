import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AnimatedWeightBars } from "@/components/ui/animated-weight-bars";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeTypewriterBox } from "@/components/ui/code-typewriter-box";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { mockMatchMedia, triggerIntersection } from "../setup";

describe("reusable UI components", () => {
  describe("Button", () => {
    it("renders variants/sizes, handles clicks, and respects disabled state", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();

      const { rerender } = render(
        <Button onClick={onClick} size="sm" variant="destructive">
          Delete
        </Button>,
      );

      const btn = screen.getByRole("button", { name: "Delete" });
      expect(btn).toHaveClass("bg-destructive");
      await user.click(btn);
      expect(onClick).toHaveBeenCalledTimes(1);

      rerender(
        <Button disabled onClick={onClick}>
          Disabled
        </Button>,
      );
      const disabledBtn = screen.getByRole("button", { name: "Disabled" });
      expect(disabledBtn).toBeDisabled();
      await user.click(disabledBtn);
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });

  describe("Badge", () => {
    it("renders variant classes and merges custom className", () => {
      render(
        <Badge className="tracking-wide" variant="success">
          Verified
        </Badge>,
      );
      const badge = screen.getByText("Verified");
      expect(badge).toHaveClass("tracking-wide");
      expect(badge.className).toContain("emerald");
    });
  });

  describe("Input", () => {
    it("accepts user input and reflects placeholder and aria-invalid", async () => {
      const user = userEvent.setup();
      render(<Input aria-invalid placeholder="Enter email" />);
      const input = screen.getByPlaceholderText("Enter email");
      expect(input).toHaveAttribute("aria-invalid", "true");

      await user.type(input, "dev@talentgraph.test");
      expect(input).toHaveValue("dev@talentgraph.test");
    });
  });

  describe("Field helpers", () => {
    it("renders label and joined error messages, returning null when empty", () => {
      const { rerender } = render(
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" />
            <FieldError
              errors={["Required", { message: "Must be valid email" }]}
            />
          </Field>
        </FieldGroup>,
      );

      expect(screen.getByText("Email")).toBeInTheDocument();
      expect(screen.getByText("Required, Must be valid email")).toBeInTheDocument();

      rerender(
        <FieldGroup>
          <Field>
            <FieldError errors={[]} />
          </Field>
        </FieldGroup>,
      );
      expect(
        screen.queryByText("Required, Must be valid email"),
      ).not.toBeInTheDocument();
    });
  });

  describe("Spinner", () => {
    it("renders an accessible status role with optional label", () => {
      render(<Spinner>Syncing...</Spinner>);
      expect(screen.getByRole("status")).toHaveTextContent("Syncing...");
    });
  });

  describe("AnimatedWeightBars", () => {
    const items = [
      { label: "Repository evidence", value: "35%", percent: 35, color: "bg-orange-500" },
      { label: "Technical assessment", value: "30%", percent: 30, color: "bg-purple-500" },
    ] as const;

    it("renders labels and settles immediately when prefers-reduced-motion is enabled", () => {
      mockMatchMedia.setMatches("(prefers-reduced-motion: reduce)", true);
      const { container } = render(<AnimatedWeightBars items={items} layout="full" />);

      expect(screen.getByText("Repository evidence")).toBeInTheDocument();
      expect(screen.getByText("35%")).toBeInTheDocument();
      expect(screen.getByText("Technical assessment")).toBeInTheDocument();

      const bars = container.querySelectorAll<HTMLElement>(".bg-orange-500, .bg-purple-500");
      expect(bars[0]?.style.width).toBe("35%");
      expect(bars[1]?.style.width).toBe("30%");
    });

    it("handles intersection trigger in indented layout without crashing", () => {
      mockMatchMedia.setMatches("(prefers-reduced-motion: reduce)", false);
      render(<AnimatedWeightBars items={items} layout="indented" />);

      act(() => {
        triggerIntersection(true);
      });

      expect(screen.getByText("Repository evidence")).toBeInTheDocument();
      expect(screen.getByText("30%")).toBeInTheDocument();
    });
  });

  describe("CodeTypewriterBox", () => {
    it("renders full accessible sr-only lines and respects reduced motion", () => {
      mockMatchMedia.setMatches("(prefers-reduced-motion: reduce)", true);
      render(<CodeTypewriterBox />);

      expect(
        screen.getAllByText("// Evidence stays inspectable").length,
      ).toBeGreaterThanOrEqual(2);
      expect(
        screen.getAllByText("→ recruiter review required").length,
      ).toBeGreaterThanOrEqual(2);
    });

    it("starts typing smoothly when scrolled into view", () => {
      mockMatchMedia.setMatches("(prefers-reduced-motion: reduce)", false);
      render(<CodeTypewriterBox />);

      act(() => {
        triggerIntersection(true);
      });

      expect(
        screen.getAllByText("// Evidence stays inspectable").length,
      ).toBeGreaterThanOrEqual(1);
    });
  });
});
