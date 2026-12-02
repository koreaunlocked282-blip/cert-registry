import type { NextConfig } from "next";

/**
 * Security headers for the static and server-rendered pages.
 * No CSP is set here: Next.js injects inline scripts that a strict CSP would block.
 * A nonce-based CSP is a documented follow-up (docs/SECURITY.md, frontend section).
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
