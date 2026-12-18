import { get, set } from "idb-keyval";

const WEB_IDENTITY_KEY = "wavesline.identity.ed25519.v1";

type StoredWebIdentity = {
    privateKey: CryptoKey;
    publicKeyHex: string;
};

export type DeviceIdentity = {
    publicKeyHex: string;
};

function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
    ).join("");
}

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

let identityPromise: Promise<DeviceIdentity> | null = null;

export function loadOrCreateDeviceIdentity(): Promise<DeviceIdentity> {
    // Reuse an in-flight load if React calls this effect twice in development.
    if (identityPromise === null) {
        identityPromise = createOrLoadIdentity().catch((error: unknown) => {
            identityPromise = null;
            throw error;
        });
    }

    return identityPromise;
}

async function createOrLoadIdentity(): Promise<DeviceIdentity> {
    const browserCrypto = getBrowserCrypto();
    const stored = await get<StoredWebIdentity>(WEB_IDENTITY_KEY);

    if (stored !== undefined) {
        const validPublicKey =
        typeof stored.publicKeyHex === "string" &&
        /^(?:[0-9a-f]{2}){32}$/i.test(stored.publicKeyHex);

        const validPrivateKey =
        stored.privateKey?.type === "private" &&
        stored.privateKey.extractable === false &&
        stored.privateKey.algorithm.name === "Ed25519";

        if (!validPublicKey || !validPrivateKey) {
            throw new Error("The saved browser identity is invalid.");
        }

        return { publicKeyHex: stored.publicKeyHex };
    }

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

    // The public key is exportable; the private key remains non-exportable.
    const publicKeyBytes = new Uint8Array(
        await browserCrypto.subtle.exportKey("raw", keyPair.publicKey),
    );

    if (publicKeyBytes.length !== 32) {
        throw new Error("The browser returned an unexpected Ed25519 public key.");
    }

    const identity: StoredWebIdentity = {
        privateKey: keyPair.privateKey,
            publicKeyHex: bytesToHex(publicKeyBytes),
    };

    await set(WEB_IDENTITY_KEY, identity);

    return { publicKeyHex: identity.publicKeyHex };
}
