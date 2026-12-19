import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { ed25519 } from "@noble/curves/ed25519.js";
import type {
    KeyId,
    KeyStore,
    PublicKeyRecord,
} from "./keyStore.contract";

const STORAGE_KEYS: Record<KeyId, string> = {
    // Preserve the key used by deviceIdentity.native.ts.
    "device-signing": "wavesline.identity.ed25519.seed.v1",
    "account-root": "wavesline.account.ed25519.seed.v1",
};

function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToSeed(hex: string): Uint8Array {
    if (!/^(?:[0-9a-f]{2}){32}$/i.test(hex)) {
        throw new Error("Saved WavesLine identity key is invalid.");
    }

    const seed = new Uint8Array(32);

    for (let i = 0; i < seed.length; i += 1) {
        seed[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }

    return seed;
}

async function readSeed(keyId: KeyId): Promise<Uint8Array | null> {
    const storedHex = await SecureStore.getItemAsync(STORAGE_KEYS[keyId]);
    return storedHex === null ? null : hexToSeed(storedHex);
}

function toRecord(keyId: KeyId, seed: Uint8Array): PublicKeyRecord {
    return {
        keyId,
        algorithm: "Ed25519",
        publicKeyHex: bytesToHex(ed25519.getPublicKey(seed)),
    };
}

export const keyStore: KeyStore = {
    async hasKey(keyId) {
        return (await readSeed(keyId)) !== null;
    },

    async createKey(keyId) {
        let seed = await readSeed(keyId);

        // Idempotent: never replace an existing identity key.
        if (seed === null) {
            seed = await Crypto.getRandomBytesAsync(32);
            await SecureStore.setItemAsync(
                STORAGE_KEYS[keyId],
                bytesToHex(seed),
            );
        }

        return toRecord(keyId, seed);
    },

    async getPublicKey(keyId) {
        const seed = await readSeed(keyId);
        return seed === null ? null : toRecord(keyId, seed);
    },

    async sign(keyId, message) {
        const seed = await readSeed(keyId);

        if (seed === null) {
            throw new Error(`No ${keyId} key exists on this device.`);
        }

        return ed25519.sign(message, seed);
    },

    async deleteKey(keyId) {
        await SecureStore.deleteItemAsync(STORAGE_KEYS[keyId]);
    },
};
