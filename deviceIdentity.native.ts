import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { ed25519 } from "@noble/curves/ed25519.js";

const PRIVATE_SEED_KEY = "wavesline.identity.ed25519.seed.v1";

export type DeviceIdentity = {
    publicKeyHex: string;
};

function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
    ).join("");
}

function hexToBytes(hex: string): Uint8Array {
    if (!/^(?:[0-9a-f]{2}){32}$/i.test(hex)) {
        throw new Error("Saved WavesLine identity key is invalid.");
    }

    const bytes = new Uint8Array(32);

    for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }

    return bytes;
}

let identityPromise: Promise<DeviceIdentity> | null = null;

export function loadOrCreateDeviceIdentity(): Promise<DeviceIdentity> {
    if (identityPromise === null) {
        identityPromise = createOrLoadDeviceIdentity().catch((error: unknown) => {
            identityPromise = null;
            throw error;
        });
    }

    return identityPromise;
}

async function createOrLoadDeviceIdentity(): Promise<DeviceIdentity> {
    let seedHex = await SecureStore.getItemAsync(PRIVATE_SEED_KEY);
    let privateSeed: Uint8Array;

    if (seedHex === null) {
        // Generate a fresh 32-byte seed using Expo's secure random source.
        privateSeed = await Crypto.getRandomBytesAsync(32);
        seedHex = bytesToHex(privateSeed);

        // Store the private seed in OS-backed secure storage—not AsyncStorage.
        await SecureStore.setItemAsync(PRIVATE_SEED_KEY, seedHex);
    } else {
        privateSeed = hexToBytes(seedHex);
    }

    // Derive the public key from the private seed. Only return the public key.
    const publicKey = ed25519.getPublicKey(privateSeed);

    return {
        publicKeyHex: bytesToHex(publicKey),
    };
}
