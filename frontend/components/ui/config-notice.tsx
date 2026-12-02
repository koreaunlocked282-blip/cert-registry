import { frontendConfig } from "@/lib/config";
import { Notice } from "./notice";

/**
 * Shown on every page that depends on the contract. Names the missing or invalid public
 * variables only; it never prints a value, in case a value was pasted in by mistake.
 */
export function ConfigNotice() {
  if (frontendConfig.state === "ready") return null;
  if (frontendConfig.state === "unconfigured") {
    return (
      <Notice tone="warn">
        The registry contract is not configured for this site yet, so verification and the issuer and admin tools are
        unavailable. Public settings needed: {frontendConfig.missing.join(", ")}. Nothing has been deployed by this
        build.
      </Notice>
    );
  }
  return (
    <Notice tone="error">
      <p className="font-medium">The site configuration is invalid, so the contract is not being used.</p>
      <ul className="mt-2 list-disc pl-5">
        {frontendConfig.problems.map((p) => (
          <li key={p.variable}>
            <code>{p.variable}</code>: {p.message}
          </li>
        ))}
      </ul>
    </Notice>
  );
}
