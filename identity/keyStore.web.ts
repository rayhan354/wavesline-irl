import { del, get, set } from "idb-keyval";
import type {
    KeyId,
    KeyStore,
    PublicKeyRecord,
} from "./keyStore.contract";

const STORAGE_KEYS: Record<KeyId, string> = {
    // Preserve the key used by deviceIdentity.web.ts.
    "device-signing": "wavesline.identity.ed25519.v1",
    "account-root": "wavesline.account.ed25519.v1",
};

type StoredWebIdentity = {
    privateKey: CryptoKey;
    publicKeyHex: string;
};

function getBrowserCrypto(): Crypto {
    if (
        typeof window === "undefined" ||
        !window.isSecureContext ||
        !window.crypto?.subtle ||
        !window.indexedDB
    ) {
        throw new Error(
            "WavesLine identity requires a secure browser context with Web Crypto and IndexedDB.",
        );
    }

    return window.crypto;
}

function isValidStoredIdentity(
    stored: StoredWebIdentity | undefined,
): stored is StoredWebIdentity {
    return (
        stored !== undefined &&
        typeof stored.publicKeyHex === "string" &&
        /^(?:[0-9a-f]{2}){32}$/i.test(stored.publicKeyHex) &&
        stored.privateKey?.type === "private" &&
        stored.privateKey.extractable === false &&
        stored.privateKey.algorithm.name === "Ed25519"
    );
}

function toRecord(
    keyId: KeyId,
    stored: StoredWebIdentity,
): PublicKeyRecord {
    return {
        keyId,
        algorithm: "Ed25519",
        publicKeyHex: stored.publicKeyHex,
    };
}

async function readIdentity(
    keyId: KeyId,
): Promise<StoredWebIdentity | null> {
    const stored = await get<StoredWebIdentity>(STORAGE_KEYS[keyId]);

    if (stored === undefined) return null;

    if (!isValidStoredIdentity(stored)) {
        throw new Error("The saved browser identity is invalid.");
    }

    return stored;
}

export const keyStore: KeyStore = {
    async hasKey(keyId) {
        return (await readIdentity(keyId)) !== null;
    },

    async createKey(keyId) {
        // Idempotent: reuse the existing key instead of replacing it.
        const existing = await readIdentity(keyId);
        if (existing !== null) return toRecord(keyId, existing);

        const browserCrypto = getBrowserCrypto();

        let keyPair: CryptoKeyPair;
        try {
            keyPair = (await browserCrypto.subtle.generateKey(
                { name: "Ed25519" },
                false,
                ["sign", "verify"],
            )) as CryptoKeyPair;
        } catch {
            throw new Error(
                "This browser could not create an Ed25519 identity. Try a recent browser over HTTPS.",
            );
        }

        const publicKeyBytes = new Uint8Array(
            await browserCrypto.subtle.exportKey("raw", keyPair.publicKey),
        );

        if (publicKeyBytes.length !== 32) {
            throw new Error("The browser returned an unexpected Ed25519 public key.");
        }

        const stored: StoredWebIdentity = {
            privateKey: keyPair.privateKey,
                publicKeyHex: Array.from(publicKeyBytes, (byte) =>
                    byte.toString(16).padStart(2, "0"),
                ).join(""),
        };

        await set(STORAGE_KEYS[keyId], stored);
        return toRecord(keyId, stored);
    },

    async getPublicKey(keyId) {
        const stored = await readIdentity(keyId);
        return stored === null ? null : toRecord(keyId, stored);
    },

    async sign(keyId, message) {
        const stored = await readIdentity(keyId);

        if (stored === null) {
            throw new Error(`No ${keyId} key exists in this browser.`);
        }

        const messageBuffer = message.slice().buffer as ArrayBuffer;
        const signature = await getBrowserCrypto().subtle.sign(
            { name: "Ed25519" },
            stored.privateKey,
            messageBuffer,
        );

        return new Uint8Array(signature);
    },

    async deleteKey(keyId) {
        await del(STORAGE_KEYS[keyId]);
    },
};
