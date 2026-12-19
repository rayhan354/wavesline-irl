import { keyStore } from "./keyStore";
import type { PublicKeyRecord } from "./keyStore.contract";

/**
 * Loads the existing device-signing key, or creates it if this is a new install.
 * The private key stays inside the platform-specific key store.
 */
export async function loadOrCreateDeviceKey(): Promise<PublicKeyRecord> {
    const existing = await keyStore.getPublicKey("device-signing");

    if (existing !== null) {
        return existing;
    }

    return keyStore.createKey("device-signing");
}
