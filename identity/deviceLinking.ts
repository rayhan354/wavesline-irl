import * as Crypto from "expo-crypto";
import { ed25519 } from "@noble/curves/ed25519.js";
import { keyStore } from "./keyStore";
import {
    deriveAccountId,
    loadAccountIdentity,
} from "./accountService";
import {
    loadStoredDeviceLinkPackage,
    saveAccountIdentity,
    saveDeviceLinkPackage,
} from "./accountStorage";
import type {
    AccountIdentity,
    DeviceCertificate,
    DeviceLinkPackage,
    DeviceLinkRequest,
} from "./types";

const MAX_REQUEST_AGE_MS = 30 * 60 * 1000;
const ALLOWED_FUTURE_SKEW_MS = 60 * 1000;

function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string, expectedBytes: number): Uint8Array {
    if (
        hex.length !== expectedBytes * 2 ||
        !/^[0-9a-f]+$/i.test(hex)
    ) {
        throw new Error("Invalid hexadecimal key, nonce, or signature.");
    }

    const bytes = new Uint8Array(expectedBytes);

    for (let i = 0; i < expectedBytes; i += 1) {
        bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }

    return bytes;
}

function deviceIdForPublicKey(publicKeyHex: string): string {
    return `ed25519:${publicKeyHex.toLowerCase()}`;
}

function requestSigningBytes(
    request: Omit<DeviceLinkRequest, "signatureHex">,
): Uint8Array {
    return new TextEncoder().encode(
        [
            "wavesline-device-link-request-v1",
            request.deviceId,
            request.devicePublicKeyHex.toLowerCase(),
                                    request.nonceHex.toLowerCase(),
                                    String(request.requestedAt),
        ].join("\n"),
    );
}

function certificateSigningBytes(
    certificate: Omit<DeviceCertificate, "signatureHex">,
): Uint8Array {
    return new TextEncoder().encode(
        [
            "wavesline-device-certificate-v1",
            certificate.accountId,
            certificate.deviceId,
            certificate.devicePublicKeyHex.toLowerCase(),
                                    certificate.requestNonceHex.toLowerCase(),
                                    String(certificate.issuedAt),
        ].join("\n"),
    );
}

function parseRequest(text: string): DeviceLinkRequest {
    let value: unknown;

    try {
        value = JSON.parse(text);
    } catch {
        throw new Error("The device request is not valid JSON.");
    }

    if (typeof value !== "object" || value === null) {
        throw new Error("The device request has an invalid shape.");
    }

    return value as DeviceLinkRequest;
}

function parseLinkPackage(text: string): DeviceLinkPackage {
    let value: unknown;

    try {
        value = JSON.parse(text);
    } catch {
        throw new Error("The approval package is not valid JSON.");
    }

    if (
        typeof value !== "object" ||
        value === null ||
        (value as { schemaVersion?: unknown }).schemaVersion !== 1
    ) {
        throw new Error("The approval package has an invalid shape.");
    }

    return value as DeviceLinkPackage;
}

function sameRequest(
    left: DeviceLinkRequest,
    right: DeviceLinkRequest,
): boolean {
    return (
        left.schemaVersion === right.schemaVersion &&
        left.deviceId === right.deviceId &&
        left.devicePublicKeyHex === right.devicePublicKeyHex &&
        left.nonceHex === right.nonceHex &&
        left.requestedAt === right.requestedAt &&
        left.signatureHex === right.signatureHex
    );
}

export async function createDeviceLinkRequest():
Promise<DeviceLinkRequest> {
    const deviceKey =
    (await keyStore.getPublicKey("device-signing")) ??
    (await keyStore.createKey("device-signing"));

    const unsignedRequest: Omit<DeviceLinkRequest, "signatureHex"> = {
        schemaVersion: 1,
        deviceId: deviceIdForPublicKey(deviceKey.publicKeyHex),
        devicePublicKeyHex: deviceKey.publicKeyHex.toLowerCase(),
        nonceHex: bytesToHex(await Crypto.getRandomBytesAsync(32)),
        requestedAt: Date.now(),
    };

    const signature = await keyStore.sign(
        "device-signing",
        requestSigningBytes(unsignedRequest),
    );

    return {
        ...unsignedRequest,
        signatureHex: bytesToHex(signature),
    };
}

export async function verifyDeviceLinkRequest(
    request: DeviceLinkRequest,
    enforceFreshness = true,
): Promise<boolean> {
    try {
        if (
            request.schemaVersion !== 1 ||
            request.deviceId !== deviceIdForPublicKey(request.devicePublicKeyHex) ||
            !Number.isFinite(request.requestedAt)
        ) {
            return false;
        }

        const age = Date.now() - request.requestedAt;

        if (enforceFreshness && (age > MAX_REQUEST_AGE_MS || age < -ALLOWED_FUTURE_SKEW_MS)) {
            return false;
        }

        const unsignedRequest: Omit<DeviceLinkRequest, "signatureHex"> = {
            schemaVersion: request.schemaVersion,
            deviceId: request.deviceId,
            devicePublicKeyHex: request.devicePublicKeyHex,
            nonceHex: request.nonceHex,
            requestedAt: request.requestedAt,
        };

        return ed25519.verify(
            hexToBytes(request.signatureHex, 64),
                              requestSigningBytes(unsignedRequest),
                              hexToBytes(request.devicePublicKeyHex, 32),
        );
    } catch {
        return false;
    }
}

export async function approveDeviceLinkRequestJson(
    requestJson: string,
): Promise<string> {
    const request = parseRequest(requestJson);

    if (!(await verifyDeviceLinkRequest(request))) {
        throw new Error("The request is invalid or has expired.");
    }

    const account = await loadAccountIdentity();

    if (account === null) {
        throw new Error("Create or load an account before approving a device.");
    }

    const rootKey = await keyStore.getPublicKey("account-root");

    if (
        rootKey === null ||
        rootKey.publicKeyHex !== account.rootPublicKeyHex
    ) {
        throw new Error(
            "This installation does not hold the account-root signing key.",
        );
    }

    const unsignedCertificate: Omit<DeviceCertificate, "signatureHex"> = {
        schemaVersion: 1,
        accountId: account.accountId,
        deviceId: request.deviceId,
        devicePublicKeyHex: request.devicePublicKeyHex,
        requestNonceHex: request.nonceHex,
        issuedAt: Date.now(),
    };

    const signature = await keyStore.sign(
        "account-root",
        certificateSigningBytes(unsignedCertificate),
    );

    const linkPackage: DeviceLinkPackage = {
        schemaVersion: 1,
        account,
        request,
        certificate: {
            ...unsignedCertificate,
            signatureHex: bytesToHex(signature),
        },
    };

    return JSON.stringify(linkPackage, null, 2);
}

async function verifyDeviceCertificate(
    certificate: DeviceCertificate,
    account: AccountIdentity,
    request: DeviceLinkRequest,
): Promise<boolean> {
    try {
        if (
            certificate.schemaVersion !== 1 ||
            certificate.accountId !== account.accountId ||
            certificate.deviceId !== request.deviceId ||
            certificate.devicePublicKeyHex !== request.devicePublicKeyHex ||
            certificate.requestNonceHex !== request.nonceHex ||
            !Number.isFinite(certificate.issuedAt)
        ) {
            return false;
        }

        if (
            (await deriveAccountId(account.rootPublicKeyHex)) !== account.accountId
        ) {
            return false;
        }

        const unsignedCertificate: Omit<DeviceCertificate, "signatureHex"> = {
            schemaVersion: certificate.schemaVersion,
            accountId: certificate.accountId,
            deviceId: certificate.deviceId,
            devicePublicKeyHex: certificate.devicePublicKeyHex,
            requestNonceHex: certificate.requestNonceHex,
            issuedAt: certificate.issuedAt,
        };

        return ed25519.verify(
            hexToBytes(certificate.signatureHex, 64),
                              certificateSigningBytes(unsignedCertificate),
                              hexToBytes(account.rootPublicKeyHex, 32),
        );
    } catch {
        return false;
    }
}

export async function completeDeviceLink(
    requestJson: string,
    packageJson: string,
): Promise<AccountIdentity> {
    const request = parseRequest(requestJson);
    const linkPackage = parseLinkPackage(packageJson);

    if (!(await verifyDeviceLinkRequest(request))) {
        throw new Error("Your saved device-link request is invalid or expired.");
    }

    if (!sameRequest(request, linkPackage.request)) {
        throw new Error("The approval does not match this device's request.");
    }

    const localDeviceKey = await keyStore.getPublicKey("device-signing");

    if (
        localDeviceKey === null ||
        localDeviceKey.publicKeyHex.toLowerCase() !==
        request.devicePublicKeyHex.toLowerCase()
    ) {
        throw new Error(
            "This approval is for a different installation. Create a new request here.",
        );
    }

    const existingRootKey = await keyStore.getPublicKey("account-root");

    if (
        existingRootKey !== null &&
        existingRootKey.publicKeyHex !== linkPackage.account.rootPublicKeyHex
    ) {
        throw new Error(
            "This installation already has a different account. It was not overwritten; use a fresh browser profile or installation to link.",
        );
    }

    if (
        !(await verifyDeviceCertificate(
            linkPackage.certificate,
            linkPackage.account,
            request,
        ))
    ) {
        throw new Error("The account's device authorization could not be verified.");
    }

    await saveDeviceLinkPackage(linkPackage);
    await saveAccountIdentity(linkPackage.account);

    return linkPackage.account;
}

export async function verifyStoredDeviceLink():
Promise<AccountIdentity | null> {
    const linkPackage = await loadStoredDeviceLinkPackage();

    if (linkPackage === null) return null;

    const localDeviceKey = await keyStore.getPublicKey("device-signing");

    if (
        localDeviceKey === null ||
        localDeviceKey.publicKeyHex.toLowerCase() !==
        linkPackage.request.devicePublicKeyHex.toLowerCase() ||
        // An already approved certificate does not expire with its original request.
        // Initial approval/import still enforce the 30-minute freshness window.
        !(await verifyDeviceLinkRequest(linkPackage.request, false)) ||
        !(await verifyDeviceCertificate(
            linkPackage.certificate,
            linkPackage.account,
            linkPackage.request,
        ))
    ) {
        return null;
    }

    return linkPackage.account;
}
