"use client";

import ShinyText from "@/components/ui/shiny-text";
import { useTheme } from "@/providers/themeProvider";

export function HeroHeading() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <h1
      className="font-serif text-[clamp(2rem,8vw,3rem)] font-medium leading-[1.03] tracking-tight text-slate-950 dark:text-white sm:text-[clamp(2.5rem,3.8vw,3.5rem)]"
      id="hero-title"
    >
      <span className="block">
        <ShinyText
          color={isDark ? "#D4D4D8" : "#090D16"}
          shineColor={isDark ? "#FFFFFF" : "#71717A"}
          speed={2.8}
          delay={2}
          angle={115}
          shineWidth={38}
          softness={0.85}
          direction="right"
          easing="smooth"
          className="-my-[0.04em] py-[0.04em]"
        >
          Don&rsquo;t just claim a skill.
        </ShinyText>
      </span>
      <span className="block font-serif italic text-[#E85D04] dark:text-[#FDBA74]">
        <ShinyText
          color={isDark ? "#FDBA74" : "#E85D04"}
          shineColor={isDark ? "#FFFFFF" : "#FDBA74"}
          speed={2.8}
          delay={2}
          angle={115}
          shineWidth={42}
          softness={0.85}
          direction="right"
          easing="smooth"
          className="-my-[0.04em] py-[0.04em] pl-[0.02em] pr-[0.08em]"
        >
          Prove it.
        </ShinyText>
      </span>
    </h1>
  );
}
