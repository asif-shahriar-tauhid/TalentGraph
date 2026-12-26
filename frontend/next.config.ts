import type { NextConfig } from "next";

const isAbsoluteHttpUrl = (value?: string): value is string =>
  Boolean(value && (value.startsWith("http://") || value.startsWith("https://")));

const isLocalhostUrl = (value: string): boolean => {
  try {
    const { hostname } = new URL(value);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return value.includes("localhost") || value.includes("127.0.0.1");
  }
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    optimizePackageImports: ["lucide-react", "@base-ui/react"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    formats: ["image/webp", "image/avif"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    const isVercelOrProd =
      process.env.VERCEL === "1" ||
      Boolean(process.env.VERCEL_ENV) ||
      process.env.NODE_ENV === "production";

    const candidates = [
      process.env.BACKEND_INTERNAL_URL?.trim(),
      process.env.NEXT_PUBLIC_API_BASE_URL?.trim(),
    ].filter(isAbsoluteHttpUrl);

    const resolvedUrl = isVercelOrProd
      ? candidates.find((url) => !isLocalhostUrl(url))
      : (candidates[0] ?? "http://localhost:5000");

    if (!resolvedUrl) {
      console.warn(
        "[next.config.ts] /api/v1/* rewrites are disabled because BACKEND_INTERNAL_URL is not configured for production.",
      );
      return [];
    }

    const cleanUrl = resolvedUrl.replace(/\/+$/, "").replace(/\/api\/v1$/, "");

    return [
      {
        source: "/api/v1/:path*",
        destination: `${cleanUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
