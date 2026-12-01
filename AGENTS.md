# TalentGraph Frontend Architecture Guardrails

These rules apply to all new frontend pages and components. Follow them
alongside the detailed frontend guidance in `frontend/AGENTS.md` and
`frontend/DESIGN.md`.

## Theme and Contrast

- Dark mode is the default theme. Use `#0B0C0E` and `#121417` as the primary
  dark surfaces.
- Light mode is mandatory and must remain high contrast. Use `#FFFFFF` and
  `#F8FAFC` for light surfaces, `#090D16` for primary text, and vibrant
  `#F97316` / `#E85D04` orange accents.
- Use high-contrast emerald and amber badge treatments in both themes.
- Never hardcode a dark-only background. Every background must have an
  appropriate light-mode counterpart using `light:` or `html:not(.dark)`
  styling.

## Responsive, Mobile-First Layout

- Every new page, grid, modal, and data table must work cleanly from 360px
  mobile width through 1440px desktop width.
- Prevent horizontal page overflow with `overflow-x: clip` (or the equivalent
  `overflow-x-clip` utility).
- Use `min-h-[calc(100svh-4rem)]` for hero and section spacing where applicable.
- Put wide data tables in `overflow-x-auto` wrappers so they can scroll without
  causing page-level horizontal overflow.

## Unified Navigation

- Public pages must use the shared `LandingNavbar`.
- Dashboard pages must use the shared `DashboardShell`.
- Do not create duplicate or page-specific headers.

## Local Development Stability

- Start the frontend development server from the `frontend` directory with
  `npx next dev --webpack`.
- Do not use the default Turbopack development command; it can cause CSS memory
  crashes (`0xc0000409`).
