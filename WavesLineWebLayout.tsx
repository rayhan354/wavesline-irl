// Import modules
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { LiveState } from "./messaging/livePeer";
import { deliveryLabel } from "./messaging/protocol";
import {
    Pressable,
    ScrollView,
    Text,
    TextInput,
    useWindowDimensions,
    View,
} from "react-native";

// Import from files
import type { Chat, Subtopic } from "./App";
import AccountPanel from "./AccountPanel";
import { colors as themeColors } from "./theme";
import ContactExchangePanel from "./ContactExchangePanel";
import type { ContactInvite } from "./identity/contactInvites";

type Topic = Chat["topics"][number];
type Pane = "sessions" | "topics" | "messages";

type Props = {
    chats: Chat[];
    connectionPanel: ReactNode;
    liveState: LiveState;
    storageError: string | null;
    onSendMessage: (
        chatId: string,
        topicId: string,
        subtopicId: string | null,
        text: string,
    ) => Promise<void>;
    onImportContact: (invite: ContactInvite) => Promise<void>;
};

const colors = {
    background: themeColors.background,
    panel: themeColors.surface,
    panelRaised: themeColors.surfaceRaised,
    panelSelected: themeColors.accentSoft,
    border: themeColors.border,
    text: themeColors.text,
    muted: themeColors.textMuted,
    accent: themeColors.accent,
    accentSoft: themeColors.textMuted,
    ownBubble: themeColors.accentSoft,
    otherBubble: themeColors.surfaceRaised,
};

export default function WavesLineWebLayout({
    chats,
    onSendMessage,
    onImportContact,
    connectionPanel,
    liveState,
    storageError,
}: Props) {
    const { width } = useWindowDimensions();
    const isWide = width >= 1000;

    const [selectedChatId, setSelectedChatId] = useState<string | null>(
        chats[0]?.id ?? null,
    );
    const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
        chats[0]?.topics[0]?.id ?? null,
    );
    const [selectedSubtopicId, setSelectedSubtopicId] = useState<string | null>(
        null,
    );
    const [activePane, setActivePane] = useState<Pane>("sessions");
    const [draft, setDraft] = useState("");
    const [isSending, setIsSending] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);

    const selectedChat =
    chats.find((chat) => chat.id === selectedChatId) ?? chats[0];

    const selectedTopic =
    selectedChat?.topics.find((topic) => topic.id === selectedTopicId) ??
    selectedChat?.topics[0];

    const selectedSubtopic: Subtopic | undefined =
    selectedTopic?.subtopics?.find(
        (subtopic) => subtopic.id === selectedSubtopicId,
    );

    const activeThread = selectedSubtopic ?? selectedTopic;
    const messages = activeThread?.messages ?? [];

    useEffect(() => {
        if (!selectedChat && chats[0]) {
            setSelectedChatId(chats[0].id);
            setSelectedTopicId(chats[0].topics[0]?.id ?? null);
        }
    }, [chats, selectedChat]);

    function openChat(chat: Chat) {
        setSelectedChatId(chat.id);
        setSelectedTopicId(chat.topics[0]?.id ?? null);
        setSelectedSubtopicId(null);

        if (!isWide) {
            setActivePane("topics");
        }
    }

    function openTopic(topic: Topic) {
        setSelectedTopicId(topic.id);
        setSelectedSubtopicId(null);

        if (!isWide) {
            setActivePane("messages");
        }
    }

    function openSubtopic(topic: Topic, subtopic: Subtopic) {
        setSelectedTopicId(topic.id);
        setSelectedSubtopicId(subtopic.id);

        if (!isWide) {
            setActivePane("messages");
        }
    }

    async function sendDraft() {
        const text = draft.trim();
        if (isSending || !text || !selectedChat || !selectedTopic) return;
        setIsSending(true);
        setSendError(null);
        try {
            await onSendMessage(selectedChat.id, selectedTopic.id, selectedSubtopic?.id ?? null, text);
            setDraft("");
        } catch (error: unknown) {
            setSendError(error instanceof Error ? error.message : "Could not send message.");
        } finally {
            setIsSending(false);
        }
    }

    const showSessions = isWide || activePane === "sessions";
    const showTopics = isWide || activePane === "topics";
    const showMessages = isWide || activePane === "messages";

    return (
        <View style={[styles.app, !isWide && { flexDirection: "column" }]}>
        {!isWide && (
            <View style={styles.mobileNav}>
            {(
                [
                    ["sessions", "Sessions"],
              ["topics", "Topics"],
              ["messages", "Messages"],
                ] as const
            ).map(([pane, label]) => (
                <Pressable
                key={pane}
                onPress={() => setActivePane(pane)}
                style={[
                    styles.mobileNavButton,
                    activePane === pane && styles.mobileNavButtonActive,
                ]}
                >
                <Text
                style={[
                    styles.mobileNavText,
                    activePane === pane && styles.mobileNavTextActive,
                ]}
                >
                {label}
                </Text>
                </Pressable>
            ))}
            </View>
        )}

        {showSessions && (
            <View
            style={[
                styles.sessionsPane,
                isWide ? styles.sessionsPaneWide : styles.paneNarrow,
            ]}
            >
            <View style={styles.brandHeader}>
            <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>W</Text>
            </View>
            <View>
            <Text style={styles.brandTitle}>WavesLine</Text>
            <Text style={styles.brandSubtitle}>PRIVATE CHANNELS</Text>
            </View>
            </View>

            <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>SESSIONS</Text>
            <Text style={styles.sectionCount}>{chats.length}</Text>
            </View>

            <ScrollView contentContainerStyle={styles.listContent}>
            <AccountPanel />
            {connectionPanel}
            <ContactExchangePanel onImportContact={onImportContact} />
            {chats.map((chat) => {
                const selected = chat.id === selectedChat?.id;

                return (
                    <Pressable
                    key={chat.id}
                    onPress={() => openChat(chat)}
                    style={[
                        styles.sessionRow,
                        selected && styles.sessionRowSelected,
                    ]}
                    >
                    <View
                    style={[
                        styles.avatar,
                        { backgroundColor: chat.color || colors.panelRaised },
                    ]}
                    >
                    <Text style={styles.avatarText}>
                    {chat.initials || chat.name.slice(0, 2).toUpperCase()}
                    </Text>
                    </View>

                    <View style={styles.sessionInfo}>
                    <Text numberOfLines={1} style={styles.sessionName}>
                    {chat.name}
                    </Text>
                    <Text numberOfLines={1} style={styles.sessionMeta}>
                    {chat.kind === "group"
                        ? `GROUP · ${chat.memberIds.length + 1} members`
                        : "DIRECT MESSAGE"}
                        </Text>
                        </View>

                        <Text style={styles.sessionArrow}>›</Text>
                        </Pressable>
                );
            })}
            </ScrollView>
            </View>
        )}

        {showTopics && (
            <View
            style={[
                styles.topicsPane,
                isWide ? styles.topicsPaneWide : styles.paneNarrow,
            ]}
            >
            <View style={styles.paneHeader}>
            <Text style={styles.sectionTitle}>TOPIC STREAM</Text>
            <Text numberOfLines={1} style={styles.paneTitle}>
            {selectedChat?.name ?? "Choose a session"}
            </Text>
            <Text style={styles.paneHint}>
            Topics and subtopics for this session
            </Text>
            </View>

            <ScrollView contentContainerStyle={styles.topicList}>
            {!selectedChat?.topics.length ? (
                <Text style={styles.emptyText}>This session has no topics yet.</Text>
            ) : (
                selectedChat.topics.map((topic) => {
                    const topicSelected =
                    topic.id === selectedTopic?.id && !selectedSubtopic;

                    return (
                        <View key={topic.id} style={styles.topicBlock}>
                        <Pressable
                        onPress={() => openTopic(topic)}
                        style={[
                            styles.topicRow,
                            topicSelected && styles.topicRowSelected,
                        ]}
                        >
                        <Text style={styles.topicGlyph}>◈</Text>
                        <View style={styles.topicTextWrap}>
                        <Text numberOfLines={1} style={styles.topicTitle}>
                        {topic.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.topicDescription}>
                        {topic.description}
                        </Text>
                        </View>
                        <Text style={styles.topicCount}>
                        {topic.messages.length}
                        </Text>
                        </Pressable>

                        {(topic.subtopics ?? []).map((subtopic) => {
                            const subtopicSelected =
                            topic.id === selectedTopic?.id &&
                            subtopic.id === selectedSubtopic?.id;

                            return (
                                <Pressable
                                key={subtopic.id}
                                onPress={() => openSubtopic(topic, subtopic)}
                                style={[
                                    styles.subtopicRow,
                                    subtopicSelected && styles.subtopicRowSelected,
                                ]}
                                >
                                <Text style={styles.subtopicBranch}>↳</Text>
                                <View style={styles.subtopicTextWrap}>
                                <Text
                                numberOfLines={1}
                                style={styles.subtopicTitle}
                                >
                                {subtopic.title}
                                </Text>
                                {!!subtopic.description && (
                                    <Text
                                    numberOfLines={1}
                                    style={styles.topicDescription}
                                    >
                                    {subtopic.description}
                                    </Text>
                                )}
                                </View>
                                {subtopicSelected && (
                                    <View style={styles.selectedDot} />
                                )}
                                </Pressable>
                            );
                        })}
                        </View>
                    );
                })
            )}
            </ScrollView>
            </View>
        )}

        {showMessages && (
            <View
            style={[
                styles.messagesPane,
                isWide ? styles.messagesPaneWide : styles.paneNarrow,
            ]}
            >
            <View style={styles.conversationHeader}>
            <Text style={styles.conversationEyebrow}>
            {selectedChat?.name ?? "WAVESLINE"}
            {selectedSubtopic ? `  /  ${selectedTopic?.title ?? ""}` : ""}
            </Text>
            <Text style={styles.conversationTitle}>
            {activeThread?.title ?? "Select a topic"}
            </Text>
            <Text style={styles.conversationDescription}>
            {activeThread?.description ?? "Choose a topic to open its thread."}
            </Text>
            </View>

            <ScrollView
            style={styles.messageList}
            contentContainerStyle={styles.messageListContent}
            >
            {messages.length === 0 ? (
                <View style={styles.emptyThread}>
                <Text style={styles.emptyGlyph}>◈</Text>
                <Text style={styles.emptyTitle}>A quiet channel</Text>
                <Text style={styles.emptyText}>
                Send the first message in this conversation.
                </Text>
                </View>
            ) : (
                messages.map((message) => {
                    const isOwnMessage = message.author === "You";

                    return (
                        <View
                        key={message.id}
                        style={[
                            styles.messageRow,
                            isOwnMessage
                            ? styles.messageRowOwn
                            : styles.messageRowOther,
                        ]}
                        >
                        <View
                        style={[
                            styles.messageBubble,
                            isOwnMessage
                            ? styles.messageBubbleOwn
                            : styles.messageBubbleOther,
                        ]}
                        >
                        {!isOwnMessage && (
                            <Text style={styles.messageAuthor}>
                            {message.author}
                            </Text>
                        )}
                        <Text style={styles.messageText}>{message.text}</Text>
                        <Text style={styles.messageTime}>{message.time}{deliveryLabel(message) ? ` · ${deliveryLabel(message)}` : ""}</Text>
                        </View>
                        </View>
                    );
                })
            )}
            </ScrollView>

            <View style={styles.composer}>
            <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a message…"
            placeholderTextColor={colors.muted}
            style={styles.composerInput}
            multiline
            editable={!isSending}
            onSubmitEditing={() => void sendDraft()}
            />
            <Pressable
            disabled={isSending || !draft.trim()}
            onPress={() => void sendDraft()}
            style={[
                styles.sendButton,
                !draft.trim() && styles.sendButtonDisabled,
            ]}
            >
            <Text style={styles.sendButtonText}>Send</Text>
            </Pressable>
            </View>

            <Text style={styles.securityNote}>
            {sendError || storageError || liveState.detail}
            {" · Demo chats and groups remain local"}
            </Text>
            </View>
        )}
        </View>
    );
}

const styles = {
    app: {
        flex: 1,
        minHeight: 680,
        width: "100%" as const,
        flexDirection: "row" as const,
        backgroundColor: colors.background,
        color: colors.text,
    },
    paneNarrow: {
        flex: 1,
        width: "100%" as const,
    },

    sessionsPane: {
        backgroundColor: colors.panel,
    },
    topicsPane: {
        backgroundColor: colors.panel,
    },
    messagesPane: {
        backgroundColor: colors.background,
    },

    sessionsPaneWide: {
        width: 285,
        backgroundColor: colors.panel,
        borderRightWidth: 1,
        borderRightColor: colors.border,
    },
    topicsPaneWide: {
        width: 315,
        backgroundColor: colors.panel,
        borderRightWidth: 1,
        borderRightColor: colors.border,
    },
    messagesPaneWide: {
        flex: 1,
        minWidth: 0,
        backgroundColor: colors.background,
    },
    mobileNav: {
        flexDirection: "row" as const,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 8,
        backgroundColor: colors.panel,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    mobileNavButton: {
        flex: 1,
        alignItems: "center" as const,
        paddingVertical: 10,
        borderRadius: 10,
    },
    mobileNavButtonActive: {
        backgroundColor: colors.panelSelected,
    },
    mobileNavText: {
        color: colors.muted,
        fontSize: 13,
        fontWeight: "600" as const,
    },
    mobileNavTextActive: {
        color: colors.accent,
    },
    brandHeader: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 12,
        paddingHorizontal: 20,
        paddingVertical: 22,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    brandMark: {
        width: 38,
        height: 38,
        borderRadius: 13,
        alignItems: "center" as const,
        justifyContent: "center" as const,
        backgroundColor: colors.panelSelected,
        borderWidth: 1,
        borderColor: colors.accent,
    },
    brandMarkText: {
        color: colors.accent,
        fontSize: 20,
        fontWeight: "800" as const,
    },
    brandTitle: {
        color: colors.text,
        fontSize: 17,
        fontWeight: "700" as const,
    },
    brandSubtitle: {
        color: colors.muted,
        fontSize: 9,
        letterSpacing: 1.7,
        marginTop: 3,
    },
    sectionHeader: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "space-between" as const,
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 10,
    },
    sectionTitle: {
        color: colors.muted,
        fontSize: 10,
        fontWeight: "700" as const,
        letterSpacing: 1.6,
    },
    sectionCount: {
        color: colors.accent,
        fontSize: 11,
    },
    listContent: {
        paddingHorizontal: 10,
        paddingBottom: 20,
    },
    sessionRow: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 11,
        paddingHorizontal: 10,
        paddingVertical: 12,
        borderRadius: 12,
        marginBottom: 4,
    },
    sessionRowSelected: {
        backgroundColor: colors.panelSelected,
        borderLeftWidth: 2,
        borderLeftColor: colors.accent,
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 15,
        alignItems: "center" as const,
        justifyContent: "center" as const,
    },
    avatarText: {
        color: colors.text,
        fontSize: 13,
        fontWeight: "700" as const,
    },
    sessionInfo: {
        flex: 1,
        minWidth: 0,
    },
    sessionName: {
        color: colors.text,
        fontSize: 14,
        fontWeight: "600" as const,
    },
    sessionMeta: {
        color: colors.muted,
        fontSize: 9,
        letterSpacing: 0.8,
        marginTop: 5,
    },
    sessionArrow: {
        color: colors.muted,
        fontSize: 20,
    },
    paneHeader: {
        paddingHorizontal: 20,
        paddingTop: 24,
        paddingBottom: 19,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    paneTitle: {
        color: colors.text,
        fontSize: 19,
        fontWeight: "700" as const,
        marginTop: 12,
    },
    paneHint: {
        color: colors.muted,
        fontSize: 12,
        marginTop: 5,
    },
    topicList: {
        padding: 12,
        paddingBottom: 30,
    },
    topicBlock: {
        marginBottom: 7,
    },
    topicRow: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 10,
        paddingHorizontal: 10,
        paddingVertical: 12,
        borderRadius: 10,
    },
    topicRowSelected: {
        backgroundColor: colors.panelSelected,
    },
    topicGlyph: {
        color: colors.accent,
        fontSize: 17,
    },
    topicTextWrap: {
        flex: 1,
        minWidth: 0,
    },
    topicTitle: {
        color: colors.text,
        fontSize: 13,
        fontWeight: "700" as const,
    },
    topicDescription: {
        color: colors.muted,
        fontSize: 11,
        marginTop: 4,
    },
    topicCount: {
        color: colors.muted,
        fontSize: 10,
    },
    subtopicRow: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 9,
        marginLeft: 17,
        paddingHorizontal: 9,
        paddingVertical: 9,
        borderLeftWidth: 1,
        borderLeftColor: colors.border,
    },
    subtopicRowSelected: {
        backgroundColor: "#102B32",
        borderLeftWidth: 2,
        borderLeftColor: colors.accent,
    },
    subtopicBranch: {
        color: colors.accentSoft,
        fontSize: 15,
    },
    subtopicTextWrap: {
        flex: 1,
        minWidth: 0,
    },
    subtopicTitle: {
        color: colors.text,
        fontSize: 12,
        fontWeight: "600" as const,
    },
    selectedDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.accent,
    },
    conversationHeader: {
        paddingHorizontal: 28,
        paddingTop: 26,
        paddingBottom: 20,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    conversationEyebrow: {
        color: colors.accent,
        fontSize: 10,
        fontWeight: "700" as const,
        letterSpacing: 1.3,
    },
    conversationTitle: {
        color: colors.text,
        fontSize: 24,
        fontWeight: "700" as const,
        marginTop: 8,
    },
    conversationDescription: {
        color: colors.muted,
        fontSize: 12,
        marginTop: 5,
    },
    messageList: {
        flex: 1,
        minHeight: 0,
    },
    messageListContent: {
        flexGrow: 1,
        paddingHorizontal: 26,
        paddingVertical: 22,
    },
    emptyThread: {
        flex: 1,
        minHeight: 260,
        alignItems: "center" as const,
        justifyContent: "center" as const,
    },
    emptyGlyph: {
        color: colors.accent,
        fontSize: 30,
        marginBottom: 13,
    },
    emptyTitle: {
        color: colors.text,
        fontSize: 15,
        fontWeight: "700" as const,
    },
    emptyText: {
        color: colors.muted,
        fontSize: 12,
        marginTop: 7,
        textAlign: "center" as const,
    },
    messageRow: {
        width: "100%" as const,
        flexDirection: "row" as const,
        marginBottom: 12,
    },
    messageRowOwn: {
        justifyContent: "flex-end" as const,
    },
    messageRowOther: {
        justifyContent: "flex-start" as const,
    },
    messageBubble: {
        maxWidth: "76%" as const,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 15,
    },
    messageBubbleOwn: {
        backgroundColor: colors.ownBubble,
        borderBottomRightRadius: 4,
    },
    messageBubbleOther: {
        backgroundColor: colors.otherBubble,
        borderBottomLeftRadius: 4,
    },
    messageAuthor: {
        color: colors.accent,
        fontSize: 11,
        fontWeight: "700" as const,
        marginBottom: 5,
    },
    messageText: {
        color: colors.text,
        fontSize: 14,
        lineHeight: 21,
    },
    messageTime: {
        color: colors.muted,
        fontSize: 9,
        textAlign: "right" as const,
        marginTop: 6,
    },
    composer: {
        flexDirection: "row" as const,
        alignItems: "flex-end" as const,
        gap: 10,
        paddingHorizontal: 20,
        paddingVertical: 14,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },
    composerInput: {
        flex: 1,
        maxHeight: 110,
        color: colors.text,
        backgroundColor: colors.panel,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 11,
        fontSize: 14,
    },
    sendButton: {
        paddingHorizontal: 18,
        paddingVertical: 12,
        borderRadius: 12,
        backgroundColor: colors.accent,
    },
    sendButtonDisabled: {
        opacity: 0.45,
    },
    sendButtonText: {
        color: colors.background,
        fontSize: 13,
        fontWeight: "700" as const,
    },
    securityNote: {
        color: colors.muted,
        fontSize: 9,
        letterSpacing: 1,
        paddingHorizontal: 21,
        paddingBottom: 12,
    },
};
