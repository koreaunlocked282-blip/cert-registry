import type { Metadata } from "next";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <article className="max-w-2xl space-y-6 text-slate-700">
      <h1 className="text-2xl font-bold">About</h1>
      <p>
        This is a project prototype that demonstrates a verifiable credentials registry. It is built for the Sepolia test
        network. It is not a production certificate service.
      </p>
      <p>
        The site has no accounts, no analytics, and no database of documents. The only state is the public smart contract
        on the test network and the public configuration in the build.
      </p>
      <p>
        Frontend source and documentation live in the project repository. Security notes and deployment steps are in the
        docs folder.
      </p>
    </article>
  );
}
