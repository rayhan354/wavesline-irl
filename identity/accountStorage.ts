import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AccountIdentity } from "./types";

const ACCOUNT_STORAGE_KEY = "wavesline.account.metadata.v1";

function isAccountIdentity(value: unknown): value is AccountIdentity {
    if (typeof value !== "object" || value === null) return false;

    const record = value as Record<string, unknown>;

    return (
        record.schemaVersion === 1 &&
        typeof record.accountId === "string" &&
        typeof record.rootPublicKeyHex === "string" &&
        typeof record.createdAt === "number" &&
        (record.displayName === undefined ||
        typeof record.displayName === "string")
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
