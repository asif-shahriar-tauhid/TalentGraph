import Image from "next/image";
import type { HTMLAttributes } from "react";

interface LogoProps extends HTMLAttributes<HTMLDivElement> {
  size?: number;
  showText?: boolean;
}

export default function Logo({
  size = 32,
  showText = true,
  className = "",
  ...props
}: LogoProps) {
  return (
    <div
      className={`inline-flex items-center gap-2.5 font-bold tracking-tight select-none ${className}`}
      {...props}
    >
      <Image
        alt=""
        aria-hidden="true"
        className="hidden shrink-0 dark:block"
        height={size}
        src="/dark.svg"
        unoptimized
        width={size}
      />
      <Image
        alt=""
        aria-hidden="true"
        className="block shrink-0 dark:hidden"
        height={size}
        src="/light.svg"
        unoptimized
        width={size}
      />
      {showText && (
        <span className="text-lg font-extrabold tracking-tight text-foreground font-sans">
          Talent<span className="text-primary">Graph</span>
        </span>
      )}
    </div>
  );
}
