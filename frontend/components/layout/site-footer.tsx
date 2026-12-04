import { SUPPORTED_CHAIN_NAME } from "@/lib/chain";
import { BrandMark } from "@/components/ui/brand-mark";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-slate-200/80 bg-white/70">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm text-slate-600 sm:px-6 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 font-semibold text-navy-900">
            <BrandMark className="h-7 w-7" />
            Certificate Registry
          </div>
          <p className="max-w-md leading-relaxed">
            Runs on the {SUPPORTED_CHAIN_NAME} only. It is a test network, so its records have no real-world value.
          </p>
        </div>
        <div className="space-y-2 leading-relaxed">
          <p>
            Your files are hashed in your browser. They are not uploaded, stored or sent to any server. This site has no
            analytics.
          </p>
          <p>
            A VALID result shows only that this exact file is registered and not revoked. It does not confirm that the
            document is genuine, and it is not legal advice.
          </p>
        </div>
      </div>
    </footer>
  );
}
