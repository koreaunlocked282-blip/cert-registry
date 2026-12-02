import { SUPPORTED_CHAIN_NAME } from "@/lib/chain";

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-5xl space-y-2 px-4 py-6 text-sm text-slate-600">
        <p>
          Runs on the {SUPPORTED_CHAIN_NAME} only. It is a test network, so its records have no real-world value.
        </p>
        <p>
          Your files are hashed in your browser. They are not uploaded, stored or sent to any server.
          This site has no analytics.
        </p>
        <p>A VALID result shows only that this exact file is registered and not revoked. It does not confirm that the document is genuine, and it is not legal advice.</p>
      </div>
    </footer>
  );
}
