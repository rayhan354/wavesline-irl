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
import type { AccountIdentity } from "./identity/types";
import { colors } from "./theme";

export default function AccountPanel() {
    const [account, setAccount] = useState<AccountIdentity | null>(null);
    const [displayName, setDisplayName] = useState("");
    const [isLoading, setIsLoading] = useState(true);
    const [isCreating, setIsCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;

        void loadAccountIdentity()
        .then((savedAccount) => {
            if (active) setAccount(savedAccount);
        })
        .catch((loadError: unknown) => {
            if (active) {
                setError(
                    loadError instanceof Error
                    ? loadError.message
                    : "Could not load the local account.",
                );
            }
        })
        .finally(() => {
            if (active) setIsLoading(false);
        });

            return () => {
                active = false;
            };
    }, []);

    async function createAccount() {
        if (isCreating) return;

        setIsCreating(true);
        setError(null);

        try {
            const createdAccount = await createAccountIdentity(
                displayName.trim() || undefined,
            );

            setAccount(createdAccount);
            setDisplayName("");
        } catch (createError: unknown) {
            setError(
                createError instanceof Error
                ? createError.message
                : "Could not create the local account.",
            );
        } finally {
            setIsCreating(false);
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
            {account.displayName || "Local account ready"}
            </Text>
            <Text style={styles.bodyText}>
            Account ID
            </Text>
            <Text selectable style={styles.accountId}>
            {account.accountId}
            </Text>
            <Text style={styles.note}>
            This account is stored on this device or browser. Device linking
            and sync are not implemented yet.
            </Text>
            </>
        ) : (
            <>
            <Text style={styles.bodyText}>
            Create a passwordless account identity for this installation.
            </Text>
            <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Display name (optional)"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCapitalize="words"
            editable={!isCreating}
            />
            <Pressable
            accessibilityRole="button"
            disabled={isCreating}
            onPress={() => void createAccount()}
            style={({ pressed }) => [
                styles.button,
             pressed && styles.buttonPressed,
             isCreating && styles.buttonDisabled,
            ]}
            >
            <Text style={styles.buttonText}>
            {isCreating ? "Creating account…" : "Create local account"}
            </Text>
            </Pressable>
            </>
        )}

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
    accountId: {
        color: colors.text,
        fontSize: 11,
        lineHeight: 17,
        marginTop: 4,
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
    button: {
        alignItems: "center",
        backgroundColor: colors.accent,
        borderRadius: 9,
        justifyContent: "center",
        minHeight: 40,
        paddingHorizontal: 12,
    },
    buttonPressed: {
        backgroundColor: colors.accentPressed,
    },
    buttonDisabled: {
        opacity: 0.6,
    },
    buttonText: {
        color: colors.background,
        fontSize: 12,
        fontWeight: "700",
    },
    error: {
        color: "#F0A7A7",
        fontSize: 11,
        lineHeight: 16,
        marginTop: 10,
    },
});
