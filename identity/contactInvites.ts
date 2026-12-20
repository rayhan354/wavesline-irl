import { deriveAccountId, loadAccountIdentity } from "./accountService";

export type ContactInvite = {
    schemaVersion: 1;
    kind: "wavesline-contact-invite";
    accountId: string;
    rootPublicKeyHex: string;
    displayName?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

export async function createContactInviteJson(): Promise<string> {
    const account = await loadAccountIdentity();

    if (account === null) {
        throw new Error("Create or link an account before creating an invite.");
    }

    const displayName = account.displayName?.trim();

    const invite: ContactInvite = {
        schemaVersion: 1,
        kind: "wavesline-contact-invite",
        accountId: account.accountId,
        rootPublicKeyHex: account.rootPublicKeyHex.toLowerCase(),
        ...(displayName ? { displayName } : {}),
    };

    return JSON.stringify(invite, null, 2);
}

export async function parseContactInviteJson(
    json: string,
): Promise<ContactInvite> {
    let value: unknown;

    try {
        value = JSON.parse(json);
    } catch {
        throw new Error("The contact invite is not valid JSON.");
    }

    if (
        !isRecord(value) ||
        value.schemaVersion !== 1 ||
        value.kind !== "wavesline-contact-invite" ||
        typeof value.accountId !== "string" ||
        typeof value.rootPublicKeyHex !== "string"
    ) {
        throw new Error("The contact invite has an unsupported or invalid format.");
    }

    const rootPublicKeyHex = value.rootPublicKeyHex.toLowerCase();

    if (!/^[0-9a-f]{64}$/.test(rootPublicKeyHex)) {
        throw new Error("The invite does not contain a valid public key.");
    }

    const expectedAccountId = await deriveAccountId(rootPublicKeyHex);

    if (value.accountId !== expectedAccountId) {
        throw new Error("The account ID does not match the public key.");
    }

    let displayName: string | undefined;

    if (value.displayName !== undefined) {
        if (
            typeof value.displayName !== "string" ||
            value.displayName.trim().length > 64
        ) {
            throw new Error("The invite has an invalid display name.");
        }

        displayName = value.displayName.trim() || undefined;
    }

    return {
        schemaVersion: 1,
        kind: "wavesline-contact-invite",
        accountId: expectedAccountId,
        rootPublicKeyHex,
        ...(displayName ? { displayName } : {}),
    };
}
