import type { Metadata } from "next";

export const metadata: Metadata = { title: "How it works" };

const STEPS = [
  "The issuer selects the final PDF and the browser computes its SHA-256 fingerprint from the exact bytes.",
  "The issuer's approved wallet submits only that 32-byte fingerprint to the registry contract, which records it with the issuer and the time.",
  "Anyone can select the same file. The browser computes the fingerprint again and asks the contract whether it is registered.",
  "The page reports VALID, REVOKED or NOT FOUND based only on the contract's answer.",
];

export default function HowItWorksPage() {
  return (
    <article className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">How it works</h1>
      <ol className="list-decimal space-y-3 pl-5 text-slate-700">
        {STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <h2 className="text-lg font-semibold">Rules that apply</h2>
      <ul className="list-disc space-y-2 pl-5 text-slate-700">
        <li>Only an approved issuer can register a fingerprint.</li>
        <li>First registration wins. A fingerprint that is already registered cannot be registered again, by anyone.</li>
        <li>Only the issuer that registered a fingerprint can revoke it. Revocation is permanent.</li>
        <li>Removing an issuer stops its new registrations. Certificates it already registered stay VALID unless they are revoked.</li>
      </ul>
      <h2 className="text-lg font-semibold">What a change does</h2>
      <p className="text-slate-700">
        SHA-256 is sensitive to every byte. Changing one byte, or re-saving the file in another program, gives a different
        fingerprint, so the original registration no longer matches.
      </p>
      <h2 className="text-lg font-semibold">What a result does not prove</h2>
      <p className="text-slate-700">
        VALID shows the registry holds this exact file. It does not check the issuer&rsquo;s real-world identity, the
        document&rsquo;s content, or whether the claim it states is true. Check those through the issuer directly.
      </p>
      <h2 className="text-lg font-semibold">Privacy</h2>
      <p className="text-slate-700">
        The file is not uploaded. Only the fingerprint is sent to the blockchain node when you check it, and no personal
        data should ever be put on-chain.
      </p>
    </article>
  );
}
