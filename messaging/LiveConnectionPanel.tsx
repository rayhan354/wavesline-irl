import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { Contact } from "../App";
import { colors } from "../theme";
import type { LivePeer, LiveState } from "./livePeer";

type Props = { contacts: Contact[]; controller: LivePeer; state: LiveState };

export default function LiveConnectionPanel({ contacts, controller, state }: Props) {
    const realContacts = contacts.filter((c) => c.accountId && c.rootPublicKeyHex);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [incoming, setIncoming] = useState("");
    const [outgoing, setOutgoing] = useState("");
    const [busy, setBusy] = useState(false);
    const [copying, setCopying] = useState(false);
    const [copyNotice, setCopyNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [expanded, setExpanded] = useState(false);
    const contact = realContacts.find((c) => c.id === selectedId) ?? realContacts[0];
    const locked = ["preparing", "waiting", "connecting", "connected", "disconnected"].includes(state.phase);

    async function run(action: () => Promise<string | void>) {
        setBusy(true);
        setError(null);
        setCopyNotice(null);
        try {
            const result = await action();
            if (typeof result === "string") setOutgoing(result);
            setIncoming("");
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Connection action failed.");
        } finally {
            setBusy(false);
        }
    }

    async function copyConnectionJson() {
        if (!outgoing || copying) return;
        setCopying(true);
        setError(null);
        setCopyNotice(null);
        try {
            // Copy the full state value, not the visible portion of the text field.
            // Connection addresses should not appear in Android clipboard previews.
            const copied = await Clipboard.setStringAsync(outgoing, {
                android: { isSensitive: true },
            });
            if (!copied) throw new Error("Clipboard access was denied. Try again or select the JSON manually on web.");
            setCopyNotice("Full connection JSON copied. Paste it into your private transfer channel.");
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Could not copy the connection JSON.");
        } finally {
            setCopying(false);
        }
    }

    return (
        <View style={styles.card}>
        <Pressable onPress={() => setExpanded((v) => !v)} accessibilityRole="button">
        <Text style={styles.heading}>LIVE CONNECTION · {state.phase.toUpperCase()}</Text>
        <Text style={styles.note}>{state.detail}</Text>
        <Text style={styles.link}>{expanded ? "Hide connection setup" : "Show connection setup"}</Text>
        </Pressable>
        {expanded && (
            <>
            <Text style={styles.note}>One live contact at a time. No camera or microphone is used.</Text>
            {!realContacts.length && <Text style={styles.note}>Import another account's contact invite first.</Text>}
            {realContacts.map((c) => (
                <Pressable key={c.id} accessibilityRole="button" disabled={locked || busy || copying}
                onPress={() => { setSelectedId(c.id); setOutgoing(""); setCopyNotice(null); }}
                style={[styles.option, c.id === contact?.id && styles.selected]}>
                <Text style={styles.body}>{c.displayName}</Text>
                </Pressable>
            ))}
            <Text style={styles.note}>Starter: create offer. Receiver: paste offer and create answer. Starter: paste answer and apply it.</Text>
            <Pressable accessibilityRole="button" disabled={!contact || locked || busy}
            onPress={() => contact && void run(() => controller.createOffer(contact))}
            style={[styles.button, (!contact || locked || busy) && styles.disabled]}>
            <Text style={styles.buttonText}>1 · Create signed offer</Text>
            </Pressable>
            <TextInput value={incoming} onChangeText={setIncoming} multiline autoCapitalize="none" autoCorrect={false}
            editable={!busy} placeholder="Paste the other person's offer or answer JSON"
            placeholderTextColor={colors.textMuted} style={styles.input} />
            <Pressable accessibilityRole="button" disabled={!contact || locked || busy || !incoming.trim()}
            onPress={() => contact && void run(() => controller.acceptOffer(contact, incoming))}
            style={[styles.button, (!contact || locked || busy || !incoming.trim()) && styles.disabled]}>
            <Text style={styles.buttonText}>2 · Verify offer & create answer</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={state.phase !== "waiting" || busy || !incoming.trim()}
            onPress={() => void run(() => controller.finishAnswer(incoming))}
            style={[styles.button, (state.phase !== "waiting" || busy || !incoming.trim()) && styles.disabled]}>
            <Text style={styles.buttonText}>3 · Verify & apply answer</Text>
            </Pressable>
            {!!outgoing && (
                <>
                <Text style={styles.note}>Copy this whole JSON to the selected contact. It contains connection addresses; don't post it publicly.</Text>
                <TextInput accessibilityLabel="Signed connection package" value={outgoing} multiline editable={false}
                selectTextOnFocus style={styles.output} />
                <Pressable accessibilityRole="button" accessibilityLabel="Copy connection JSON"
                disabled={copying || busy} onPress={() => void copyConnectionJson()}
                style={[styles.button, (copying || busy) && styles.disabled]}>
                <Text style={styles.buttonText}>{copying ? "Copying…" : "Copy connection JSON"}</Text>
                </Pressable>
                {!!copyNotice && <Text accessibilityLiveRegion="polite" style={styles.note}>{copyNotice}</Text>}
                </>
            )}
            <Pressable accessibilityRole="button" disabled={copying}
            onPress={() => { controller.close(); setOutgoing(""); setIncoming(""); setError(null); setCopyNotice(null); }}
            style={styles.option}>
            <Text style={styles.link}>Disconnect / cancel setup</Text>
            </Pressable>
            {!!error && <Text style={styles.error}>{error}</Text>}
            </>
        )}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 },
    heading: { color: colors.accent, fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },
    note: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 7 },
    link: { color: colors.accent, fontSize: 12, marginTop: 7 },
    body: { color: colors.text, fontSize: 12 },
    option: { padding: 9, marginTop: 7, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
    selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
    button: { backgroundColor: colors.accent, borderRadius: 8, padding: 10, marginTop: 8, alignItems: "center" },
    buttonText: { color: colors.background, fontSize: 11, fontWeight: "700" },
    disabled: { opacity: 0.4 },
    input: { minHeight: 90, maxHeight: 160, backgroundColor: colors.surfaceRaised, color: colors.text,
        borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 9, marginTop: 9, textAlignVertical: "top" },
        output: { height: 180, backgroundColor: colors.surfaceRaised, color: colors.text, fontFamily: "monospace", fontSize: 10,
            borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 9, marginTop: 9, textAlignVertical: "top" },
            error: { color: "#E08080", fontSize: 11, lineHeight: 16, marginTop: 8 },
});
