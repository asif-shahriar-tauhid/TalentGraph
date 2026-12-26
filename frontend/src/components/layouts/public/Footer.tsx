import Link from "next/link";
import { MapPin } from "lucide-react";
import { ThemedShinyText } from "@/components/ui/shiny-text";
import { SpecularLink } from "@/components/ui/specular-button";
import { MOBILE_APP_DOWNLOAD_URL } from "@/lib/url";

export function Footer() {
  return (
    <footer className="flex min-h-[54vh] w-full flex-col justify-between overflow-clip bg-[#E85D04] pt-7 pb-0 text-[#18181B] lg:pt-8">
      <div className="mx-auto mb-4 grid w-full max-w-[1440px] grid-cols-1 gap-8 px-4 sm:px-6 lg:mb-5 lg:grid-cols-[1.2fr_0.8fr_1fr] lg:gap-8 lg:px-8">
        <div className="min-w-0">
          <h2 className="font-serif text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            <ThemedShinyText
              className="-my-[0.04em] py-[0.04em]"
              delay={2.4}
              shineWidth={28}
              softness={0.75}
              speed={3}
              tone="footer-dark"
            >
              Let&apos;s design what&apos;s next.
            </ThemedShinyText>
          </h2>
          <SpecularLink
            className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-bold uppercase tracking-wider text-black hover:bg-white/85"
            href="mailto:team@talentgraph.io"
            tone="footer-white"
          >
            Contact us
          </SpecularLink>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex min-w-0 flex-col items-start space-y-1.5 text-base font-bold"
        >
          <Link className="break-words transition-opacity hover:opacity-75" href="/#about">
            About us
          </Link>
          <Link className="break-words transition-opacity hover:opacity-75" href="/privacy">
            Privacy Policy
          </Link>
          <Link className="break-words transition-opacity hover:opacity-75" href="/terms">
            Legal Notice
          </Link>
          <a
            className="break-words transition-opacity hover:opacity-75"
            download="TalentGraph.apk"
            href={MOBILE_APP_DOWNLOAD_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Download Android App
          </a>
          <Link
            className="break-words transition-opacity hover:opacity-75"
            href="mailto:team@talentgraph.io"
          >
            Get in touch
          </Link>
        </nav>

        <div className="grid min-w-0 grid-cols-1 gap-5 text-left sm:grid-cols-2 lg:justify-self-end lg:text-right">
          <address className="flex min-w-0 flex-col space-y-1.5 text-sm not-italic">
            <p className="inline-flex min-w-0 flex-wrap items-center justify-start gap-2 font-bold lg:justify-end">
              <MapPin aria-hidden="true" className="size-4 shrink-0" />
              Dhaka, Bangladesh
            </p>
            <p>+880 1700 000000</p>
            <p>1212 Gulshan</p>
          </address>
          <address className="flex min-w-0 flex-col space-y-1.5 text-sm not-italic">
            <p className="inline-flex min-w-0 flex-wrap items-center justify-start gap-2 font-bold lg:justify-end">
              <MapPin aria-hidden="true" className="size-4 shrink-0" />
              Paris, France
            </p>
            <p>+33 0763858388</p>
            <p>75008 Madeleine</p>
          </address>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="w-full select-none pt-1 text-center text-[11.5vw] font-black uppercase leading-[0.8] tracking-tighter lg:text-[12vw]"
      >
        <ThemedShinyText
          angle={112}
          delay={0.6}
          glow={0.22}
          shineWidth={28}
          softness={0.78}
          speed={2.4}
          tone="footer-white"
        >
          TALENTGRAPH
        </ThemedShinyText>
      </div>
    </footer>
  );
}

