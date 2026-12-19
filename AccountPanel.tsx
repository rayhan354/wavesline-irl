import { useEffect, useState } from "react";
import {
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import {
    createAccountIdentity,
    loadAccountIdentity,
} from "./identity/accountService";
import {
    approveDeviceLinkRequestJson,
    completeDeviceLink,
    createDeviceLinkRequest,
    verifyStoredDeviceLink,
} from "./identity/deviceLinking";
import { keyStore } from "./identity/keyStore";
import type { AccountIdentity } from "./identity/types";
import { colors } from "./theme";

export default function AccountPanel() {
    const [account, setAccount] = useState<AccountIdentity | null>(null);
    const [hasRootKey, setHasRootKey] = useState(false);
    const [displayName, setDisplayName] = useState("");
    const [requestJson, setRequestJson] = useState("");
    const [responseJson, setResponseJson] = useState("");
    const [incomingRequestJson, setIncomingRequestJson] = useState("");
    const [approvedPackageJson, setApprovedPackageJson] = useState("");
    const [isLoading, setIsLoading] = useState(true);
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        let active = true;

        async function load() {
            try {
                const savedAccount = await loadAccountIdentity();
                const rootKey = await keyStore.getPublicKey("account-root");

                if (savedAccount !== null && rootKey === null) {
                    const verifiedLinkedAccount = await verifyStoredDeviceLink();

                    if (verifiedLinkedAccount === null) {
                        throw new Error(
                            "The saved linked-device authorization could not be verified.",
                        );
                    }

                    if (active) setAccount(verifiedLinkedAccount);
                } else if (active) {
                    setAccount(savedAccount);
                }

                if (active) setHasRootKey(rootKey !== null);
            } catch (loadError: unknown) {
                if (active) {
                    setError(
                        loadError instanceof Error
                        ? loadError.message
                        : "Could not load the account.",
                    );
                }
            } finally {
                if (active) setIsLoading(false);
            }
        }

        void load();

        return () => {
            active = false;
        };
    }, []);

    async function createAccount() {
        setIsBusy(true);
        setError(null);
        setNotice(null);

        try {
            const created = await createAccountIdentity(
                displayName.trim() || undefined,
            );
            setAccount(created);
            setHasRootKey(true);
            setDisplayName("");
        } catch (actionError: unknown) {
            setError(
                actionError instanceof Error
                ? actionError.message
                : "Could not create the account.",
            );
        } finally {
            setIsBusy(false);
        }
    }

    async function generateRequest() {
        setIsBusy(true);
        setError(null);
        setNotice(null);

        try {
            const request = await createDeviceLinkRequest();
            setRequestJson(JSON.stringify(request, null, 2));
            setResponseJson("");
            setNotice("Request created. Copy it to the device that owns the account.");
        } catch (actionError: unknown) {
            setError(
                actionError instanceof Error
                ? actionError.message
                : "Could not create a device-link request.",
            );
        } finally {
            setIsBusy(false);
        }
    }

    async function approveRequest() {
        setIsBusy(true);
        setError(null);
        setNotice(null);

        try {
            const approved = await approveDeviceLinkRequestJson(
                incomingRequestJson,
            );
            setApprovedPackageJson(approved);
            setNotice("Request approved. Copy this package back to the new device.");
        } catch (actionError: unknown) {
            setError(
                actionError instanceof Error
                ? actionError.message
                : "Could not approve the request.",
            );
        } finally {
            setIsBusy(false);
        }
    }

    async function finishLinking() {
        setIsBusy(true);
        setError(null);
        setNotice(null);

        try {
            const linkedAccount = await completeDeviceLink(
                requestJson,
                responseJson,
            );
            setAccount(linkedAccount);
            setHasRootKey(false);
            setRequestJson("");
            setResponseJson("");
            setNotice("This installation is now linked to the account.");
        } catch (actionError: unknown) {
            setError(
                actionError instanceof Error
                ? actionError.message
                : "Could not complete device linking.",
            );
        } finally {
            setIsBusy(false);
        }
    }

    return (
        <View style={styles.card}>
        <Text style={styles.eyebrow}>ACCOUNT IDENTITY</Text>

        {isLoading ? (
            <Text style={styles.bodyText}>Checking this installation…</Text>
        ) : account ? (
            <>
            <Text style={styles.title}>
            {account.displayName || "Account ready"}
            </Text>
            <Text style={styles.bodyText}>Account ID</Text>
            <Text selectable style={styles.codeText}>
            {account.accountId}
            </Text>

            {hasRootKey ? (
                <>
                <Text style={styles.note}>
                This installation holds the account signing key and can approve
                a new device.
                </Text>
                <Text style={styles.label}>PASTE A NEW DEVICE REQUEST</Text>
                <TextInput
                value={incomingRequestJson}
                onChangeText={setIncomingRequestJson}
                placeholder="Paste the request JSON here"
                placeholderTextColor={colors.textMuted}
                style={styles.jsonInput}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                />
                <Pressable
                accessibilityRole="button"
                disabled={isBusy || !incomingRequestJson.trim()}
                onPress={() => void approveRequest()}
                style={({ pressed }) => [
                    styles.button,
                    pressed && styles.buttonPressed,
                    (isBusy || !incomingRequestJson.trim()) &&
                    styles.buttonDisabled,
                ]}
                >
                <Text style={styles.buttonText}>
                {isBusy ? "Approving…" : "Approve device"}
                </Text>
                </Pressable>

                {approvedPackageJson ? (
                    <>
                    <Text style={styles.label}>COPY THIS BACK TO THE NEW DEVICE</Text>
                    <Text selectable style={styles.codeBlock}>
                    {approvedPackageJson}
                    </Text>
                    </>
                ) : null}
                </>
            ) : (
                <Text style={styles.note}>
                This device is linked, but cannot approve additional devices yet.
                Keep the original account device; recovery and delegated approval
                are not implemented.
                </Text>
            )}
            </>
        ) : (
            <>
            <Text style={styles.bodyText}>
            Create a new local account, or link this installation to an account
            already on another device.
            </Text>

            <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Display name (optional)"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCapitalize="words"
            editable={!isBusy}
            />
            <Pressable
            accessibilityRole="button"
            disabled={isBusy}
            onPress={() => void createAccount()}
            style={({ pressed }) => [
                styles.button,
                pressed && styles.buttonPressed,
                isBusy && styles.buttonDisabled,
            ]}
            >
            <Text style={styles.buttonText}>
            {isBusy ? "Working…" : "Create local account"}
            </Text>
            </Pressable>

            <Text style={styles.divider}>OR LINK THIS INSTALLATION</Text>
            <Pressable
            accessibilityRole="button"
            disabled={isBusy}
            onPress={() => void generateRequest()}
            style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
                isBusy && styles.buttonDisabled,
            ]}
            >
            <Text style={styles.secondaryButtonText}>
            Create device-link request
            </Text>
            </Pressable>

            {requestJson ? (
                <>
                <Text style={styles.label}>COPY THIS REQUEST</Text>
                <Text selectable style={styles.codeBlock}>
                {requestJson}
                </Text>

                <Text style={styles.label}>PASTE THE APPROVAL PACKAGE</Text>
                <TextInput
                value={responseJson}
                onChangeText={setResponseJson}
                placeholder="Paste the approved package here"
                placeholderTextColor={colors.textMuted}
                style={styles.jsonInput}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                />
                <Pressable
                accessibilityRole="button"
                disabled={isBusy || !responseJson.trim()}
                onPress={() => void finishLinking()}
                style={({ pressed }) => [
                    styles.button,
                    pressed && styles.buttonPressed,
                    (isBusy || !responseJson.trim()) && styles.buttonDisabled,
                ]}
                >
                <Text style={styles.buttonText}>
                {isBusy ? "Linking…" : "Verify and link account"}
                </Text>
                </Pressable>
                </>
            ) : null}
            </>
        )}

        {notice ? <Text style={styles.note}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: 14,
        borderWidth: 1,
        marginBottom: 16,
        padding: 14,
    },
    eyebrow: {
        color: colors.accent,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 1.2,
        marginBottom: 8,
    },
    title: {
        color: colors.text,
        fontSize: 15,
        fontWeight: "700",
        marginBottom: 8,
    },
    bodyText: {
        color: colors.textMuted,
        fontSize: 12,
        lineHeight: 18,
        marginBottom: 10,
    },
    label: {
        color: colors.textMuted,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 0.8,
        marginTop: 14,
        marginBottom: 7,
    },
    note: {
        color: colors.textMuted,
        fontSize: 11,
        lineHeight: 16,
        marginTop: 10,
    },
    input: {
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.border,
        borderRadius: 9,
        borderWidth: 1,
        color: colors.text,
        minHeight: 42,
        paddingHorizontal: 10,
        marginBottom: 10,
    },
    jsonInput: {
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.border,
        borderRadius: 9,
        borderWidth: 1,
        color: colors.text,
        minHeight: 110,
        padding: 10,
        textAlignVertical: "top",
        marginBottom: 10,
    },
    codeText: {
        color: colors.text,
        fontSize: 11,
        lineHeight: 17,
    },
    codeBlock: {
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.border,
        borderRadius: 9,
        borderWidth: 1,
        color: colors.text,
        fontSize: 10,
        lineHeight: 15,
        marginTop: 4,
        padding: 10,
    },
    button: {
        alignItems: "center",
        backgroundColor: colors.accent,
        borderRadius: 9,
        justifyContent: "center",
        minHeight: 40,
        paddingHorizontal: 12,
    },
    secondaryButton: {
        alignItems: "center",
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.border,
        borderRadius: 9,
        borderWidth: 1,
        justifyContent: "center",
        minHeight: 40,
        paddingHorizontal: 12,
    },
    buttonPressed: {
        backgroundColor: colors.accentPressed,
    },
    buttonDisabled: {
        opacity: 0.5,
    },
    buttonText: {
        color: colors.background,
        fontSize: 12,
        fontWeight: "700",
    },
    secondaryButtonText: {
        color: colors.accent,
        fontSize: 12,
        fontWeight: "700",
    },
    divider: {
        color: colors.textMuted,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 1,
        marginTop: 18,
        marginBottom: 9,
        textAlign: "center",
    },
    error: {
        color: "#F0A7A7",
        fontSize: 11,
        lineHeight: 16,
        marginTop: 10,
    },
});
