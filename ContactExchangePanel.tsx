import { useState } from "react";
import {
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import {
    createContactInviteJson,
    parseContactInviteJson,
} from "./identity/contactInvites";
import type { ContactInvite } from "./identity/contactInvites";
import { colors } from "./theme";

type Props = {
    onImportContact: (invite: ContactInvite) => Promise<void>;
};

export default function ContactExchangePanel({ onImportContact }: Props) {
    const [inviteJson, setInviteJson] = useState("");
    const [incomingJson, setIncomingJson] = useState("");
    const [isBusy, setIsBusy] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function createInvite() {
        setIsBusy(true);
        setNotice(null);
        setError(null);

        try {
            setInviteJson(await createContactInviteJson());
            setNotice("Invite created. Copy this JSON and send it to your contact.");
        } catch (actionError: unknown) {
            setError(
                actionError instanceof Error
                ? actionError.message
                : "Could not create the contact invite.",
            );
        } finally {
            setIsBusy(false);
        }
    }

    async function importInvite() {
        setIsBusy(true);
        setNotice(null);
        setError(null);

        try {
            const invite = await parseContactInviteJson(incomingJson);
            await onImportContact(invite);
            setIncomingJson("");
            setNotice("Contact added. Use Live connection to start messaging.");
        } catch (actionError: unknown) {
            setError(
                actionError instanceof Error
                ? actionError.message
                : "Could not import the contact invite.",
            );
        } finally {
            setIsBusy(false);
        }
    }

    return (
        <View style={styles.card}>
        <Text style={styles.title}>CONTACT EXCHANGE</Text>
        <Text style={styles.body}>
        Exchange public account invites manually, then use Live connection
        to start messaging.
        </Text>

        <Pressable
        accessibilityRole="button"
        disabled={isBusy}
        onPress={() => void createInvite()}
        style={({ pressed }) => [
            styles.button,
            pressed && styles.pressed,
            isBusy && styles.disabled,
        ]}
        >
        <Text style={styles.buttonText}>
        {isBusy ? "Working…" : "Create my contact invite"}
        </Text>
        </Pressable>

        {inviteJson ? (
            <>
            <Text style={styles.label}>YOUR PUBLIC INVITE · COPY THIS</Text>
            <Text selectable style={styles.code}>
            {inviteJson}
            </Text>
            </>
        ) : null}

        <Text style={styles.label}>PASTE SOMEONE ELSE’S INVITE</Text>
        <TextInput
        value={incomingJson}
        onChangeText={setIncomingJson}
        placeholder="Paste contact invite JSON"
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        />

        <Pressable
        accessibilityRole="button"
        disabled={isBusy || !incomingJson.trim()}
        onPress={() => void importInvite()}
        style={({ pressed }) => [
            styles.button,
            pressed && styles.pressed,
            (isBusy || !incomingJson.trim()) && styles.disabled,
        ]}
        >
        <Text style={styles.buttonText}>
        {isBusy ? "Verifying…" : "Verify and add contact"}
        </Text>
        </Pressable>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: 12,
        borderWidth: 1,
        marginBottom: 14,
        padding: 12,
    },
    title: {
        color: colors.accent,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 1.1,
        marginBottom: 7,
    },
    body: {
        color: colors.textMuted,
        fontSize: 11,
        lineHeight: 16,
        marginBottom: 10,
    },
    label: {
        color: colors.textMuted,
        fontSize: 9,
        fontWeight: "700",
        letterSpacing: 0.7,
        marginTop: 12,
        marginBottom: 6,
    },
    code: {
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.border,
        borderRadius: 8,
        borderWidth: 1,
        color: colors.text,
        fontFamily: "monospace",
        fontSize: 10,
        lineHeight: 15,
        padding: 9,
    },
    input: {
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.border,
        borderRadius: 8,
        borderWidth: 1,
        color: colors.text,
        minHeight: 82,
        padding: 9,
        textAlignVertical: "top",
    },
    button: {
        alignItems: "center",
        backgroundColor: colors.accent,
        borderRadius: 8,
        justifyContent: "center",
        marginTop: 8,
        minHeight: 38,
        paddingHorizontal: 10,
    },
    buttonText: {
        color: colors.background,
        fontSize: 11,
        fontWeight: "700",
    },
    pressed: {
        opacity: 0.75,
    },
    disabled: {
        opacity: 0.45,
    },
    notice: {
        color: colors.accent,
        fontSize: 11,
        lineHeight: 16,
        marginTop: 9,
    },
    error: {
        color: "#E08080",
        fontSize: 11,
        lineHeight: 16,
        marginTop: 9,
    },
});
