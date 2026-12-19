export type PlatformKind = "android" | "ios" | "web";

export type AccountIdentity = {
    schemaVersion: 1;
    accountId: string;
    rootPublicKeyHex: string;
    createdAt: number;
    displayName?: string;
};

export type DeviceIdentity = {
    schemaVersion: 1;
    deviceId: string;
    devicePublicKeyHex: string;
    platform: PlatformKind;
    createdAt: number;
    deviceLabel: string;
};

export type DeviceCertificate = {
    schemaVersion: 1;
    accountId: string;
    deviceId: string;
    devicePublicKeyHex: string;
    issuedAt: number;
    signatureHex: string;
};
