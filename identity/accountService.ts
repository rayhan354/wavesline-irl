import * as Crypto from "expo-crypto";
import { keyStore } from "./keyStore";
import {
    loadStoredAccountIdentity,
    loadStoredDeviceLinkPackage,
    saveAccountIdentity,
} from "./accountStorage";
import type { AccountIdentity } from "./types";

export async function deriveAccountId(
    rootPublicKeyHex: string,
): Promise<string> {
    const digest = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        `wavesline-account-v1:${rootPublicKeyHex}`,
    );

    return `wl1_${digest.toLowerCase()}`;
}

export async function loadAccountIdentity():
Promise<AccountIdentity | null> {
    const stored = await loadStoredAccountIdentity();
    const rootKey = await keyStore.getPublicKey("account-root");

    if (rootKey === null) {
        const linkPackage = await loadStoredDeviceLinkPackage();

        if (linkPackage === null) {
            if (stored !== null) {
                throw new Error(
                    "Account metadata exists without a root key or device-link authorization.",
                );
            }

            return null;
        }

        if (
            stored !== null &&
            (stored.accountId !== linkPackage.account.accountId ||
            stored.rootPublicKeyHex !== linkPackage.account.rootPublicKeyHex)
        ) {
            throw new Error(
                "Saved account metadata does not match the linked account.",
            );
        }

        if (stored !== null) return stored;

        await saveAccountIdentity(linkPackage.account);
        return linkPackage.account;
    }

    const expectedAccountId = await deriveAccountId(rootKey.publicKeyHex);

    if (stored !== null) {
        if (
            stored.rootPublicKeyHex !== rootKey.publicKeyHex ||
            stored.accountId !== expectedAccountId
        ) {
            throw new Error(
                "Saved account metadata does not match this installation's account key.",
            );
        }

        return stored;
    }

    const repairedIdentity: AccountIdentity = {
        schemaVersion: 1,
        accountId: expectedAccountId,
        rootPublicKeyHex: rootKey.publicKeyHex,
        createdAt: Date.now(),
    };

    await saveAccountIdentity(repairedIdentity);
    return repairedIdentity;
}

export async function createAccountIdentity(
    displayName?: string,
): Promise<AccountIdentity> {
    const existing = await loadAccountIdentity();

    if (existing !== null) {
        throw new Error("An account already exists on this installation.");
    }

    const rootKey = await keyStore.createKey("account-root");
    const accountId = await deriveAccountId(rootKey.publicKeyHex);
    const cleanedName = displayName?.trim();

    const identity: AccountIdentity = {
        schemaVersion: 1,
        accountId,
        rootPublicKeyHex: rootKey.publicKeyHex,
        createdAt: Date.now(),
        ...(cleanedName ? { displayName: cleanedName } : {}),
    };

    await saveAccountIdentity(identity);
    return identity;
}
