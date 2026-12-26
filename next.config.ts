import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.0.103"],
  poweredByHeader: false,
  // Lets page changes animate. Browsers without support switch pages at once.
  experimental: { viewTransition: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Nobody else may show the app inside their page and trick people into clicking.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async redirects() {
    // These pages describe things that do not exist yet (billing, an API, integrations, a
    // community). Remove a line to bring a page back once it is true.
    const unfinished = ["billing", "blog", "changelog", "community", "developers-api", "integrations", "templates", "security-policy", "cookie-policy"];
    return [
      ...unfinished.map((page) => ({ source: `/info/${page}`, destination: "/info/features", permanent: false })),
      { source: "/info/profile", destination: "/info/settings", permanent: false },
      { source: "/info/keyboard-shortcuts", destination: "/info/help-center", permanent: false },
    ];
  },
};

export default nextConfig;
