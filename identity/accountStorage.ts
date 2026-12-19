import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
    AccountIdentity,
    DeviceCertificate,
    DeviceLinkPackage,
    DeviceLinkRequest,
} from "./types";

const ACCOUNT_STORAGE_KEY = "wavesline.account.metadata.v1";
const LINK_PACKAGE_STORAGE_KEY = "wavesline.account.device-link.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isAccountIdentity(value: unknown): value is AccountIdentity {
    if (!isRecord(value)) return false;

    return (
        value.schemaVersion === 1 &&
        typeof value.accountId === "string" &&
        typeof value.rootPublicKeyHex === "string" &&
        typeof value.createdAt === "number" &&
        (value.displayName === undefined ||
        typeof value.displayName === "string")
    );
}

function isDeviceLinkRequest(value: unknown): value is DeviceLinkRequest {
    if (!isRecord(value)) return false;

    return (
        value.schemaVersion === 1 &&
        typeof value.deviceId === "string" &&
        typeof value.devicePublicKeyHex === "string" &&
        typeof value.nonceHex === "string" &&
        typeof value.requestedAt === "number" &&
        typeof value.signatureHex === "string"
    );
}

function isDeviceCertificate(value: unknown): value is DeviceCertificate {
    if (!isRecord(value)) return false;

    return (
        value.schemaVersion === 1 &&
        typeof value.accountId === "string" &&
        typeof value.deviceId === "string" &&
        typeof value.devicePublicKeyHex === "string" &&
        typeof value.requestNonceHex === "string" &&
        typeof value.issuedAt === "number" &&
        typeof value.signatureHex === "string"
    );
}

function isDeviceLinkPackage(value: unknown): value is DeviceLinkPackage {
    if (!isRecord(value)) return false;

    return (
        value.schemaVersion === 1 &&
        isAccountIdentity(value.account) &&
        isDeviceLinkRequest(value.request) &&
        isDeviceCertificate(value.certificate)
    );
}

export async function loadStoredAccountIdentity():
Promise<AccountIdentity | null> {
    const stored = await AsyncStorage.getItem(ACCOUNT_STORAGE_KEY);

    if (stored === null) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(stored);
    } catch {
        throw new Error("Saved WavesLine account metadata is not valid JSON.");
    }

    if (!isAccountIdentity(parsed)) {
        throw new Error("Saved WavesLine account metadata is invalid.");
    }

    return parsed;
}

export async function saveAccountIdentity(
    identity: AccountIdentity,
): Promise<void> {
    await AsyncStorage.setItem(
        ACCOUNT_STORAGE_KEY,
        JSON.stringify(identity),
    );
}

export async function loadStoredDeviceLinkPackage():
Promise<DeviceLinkPackage | null> {
    const stored = await AsyncStorage.getItem(LINK_PACKAGE_STORAGE_KEY);

    if (stored === null) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(stored);
    } catch {
        throw new Error("Saved device-link authorization is not valid JSON.");
    }

    if (!isDeviceLinkPackage(parsed)) {
        throw new Error("Saved device-link authorization is invalid.");
    }

    return parsed;
}

export async function saveDeviceLinkPackage(
    linkPackage: DeviceLinkPackage,
): Promise<void> {
    await AsyncStorage.setItem(
        LINK_PACKAGE_STORAGE_KEY,
        JSON.stringify(linkPackage),
    );
}
