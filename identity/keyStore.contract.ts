export type KeyId = "account-root" | "device-signing";

export type PublicKeyRecord = {
    keyId: KeyId;
    algorithm: "Ed25519";
    publicKeyHex: string;
};

export interface KeyStore {
    hasKey(keyId: KeyId): Promise<boolean>;

    createKey(keyId: KeyId): Promise<PublicKeyRecord>;

    getPublicKey(keyId: KeyId): Promise<PublicKeyRecord | null>;

    sign(keyId: KeyId, message: Uint8Array): Promise<Uint8Array>;

    deleteKey(keyId: KeyId): Promise<void>;
}
