import type { NextConfig } from "next";

/**
 * Security headers for the static and server-rendered pages.
 *
 * CSP (limited, static, no nonce): pages are statically rendered, and Next.js needs inline
 * scripts for hydration. A nonce-based CSP would force every page to render per request, which
 * is an architecture change, so it stays a follow-up (docs/SECURITY.md, FE-02).
 * What this CSP does block: scripts and styles from other origins, plugins, framing,
 * <base> hijacking, form posts to other origins, and network connections to any origin other
 * than the configured RPC. It does NOT block inline script injection.
 */

const DEFAULT_RPC_ORIGIN = "https://11155111.rpc.thirdweb.com"; // viem's default Sepolia endpoint

function rpcOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_RPC_URL;
  if (!raw) return DEFAULT_RPC_ORIGIN;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_RPC_ORIGIN;
  }
}

function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    // 'unsafe-eval' and websockets are needed only by the Next.js dev server (hot reload).
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${rpcOrigin()}${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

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
    return [
      {
        source: "/:path*",
        headers: [...securityHeaders, { key: "Content-Security-Policy", value: contentSecurityPolicy() }],
      },
    ];
  },
};

export default nextConfig;
