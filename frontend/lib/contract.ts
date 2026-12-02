import type { Abi } from "viem";
import registryJson from "./abi/CertificateRegistry.json";

/** ABI copied from the compiled CertificateRegistry artifact. A test checks it still matches. */
export const REGISTRY_ABI = registryJson as Abi;

export const CERTIFICATE_STATES = ["not_found", "valid", "revoked"] as const;
