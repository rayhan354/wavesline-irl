// Import modules
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  SafeAreaProvider,
  SafeAreaView,
} from "react-native-safe-area-context";

import AsyncStorage from "@react-native-async-storage/async-storage";


// Import from internal files
import WavesLineWebLayout from "./WavesLineWebLayout";
import { loadOrCreateDeviceKey } from "./identity/deviceService";
import AccountPanel from "./AccountPanel";
import { colors as themeColors } from "./theme";
import ContactExchangePanel from "./ContactExchangePanel";
import { loadAccountIdentity } from "./identity/accountService";
import type { ContactInvite } from "./identity/contactInvites";

type Screen = "chats" | "topics" | "messages";
type ChatKind = "dm" | "group";

// Demo contact record. Later, id will be derived from a public identity key.
export type Contact = {
  id: string;
  displayName: string;

  // These fields are absent on older demo contacts. We're using real accounts this time.
  accountId?: string;
  rootPublicKeyHex?: string;
};

export type Message = {
  id: string;
  author: string;
  text: string;
  time: string;
};

export type Subtopic = {
  id: string;
  title: string;
  description: string;
  messages: Message[];
};

export type Topic = {
  id: string;
  title: string;
  description: string;
  messages: Message[];
  subtopics?: Subtopic[];
};

export type Chat = {
  id: string;
  memberIds: string[];
  name: string;
  kind: ChatKind;
  initials: string;
  color: string;
  topics: Topic[];
};

export type PersistedAppData = {
  chats: Chat[];
  contacts: Contact[];
};

const STORAGE_KEY = "wavesline:local-data:v1";

const initialContacts: Contact[] = [
  { id: "contact-mira", displayName: "Mira" },
  { id: "contact-jonah", displayName: "Jonah" },
  { id: "contact-kai", displayName: "Kai" },
];

const initialChats: Chat[] = [
  {
    id: "chat-mira",
    memberIds: ["contact-mira"],
    name: "Mira",
    kind: "dm",
    initials: "MI",
    color: "#7758D8",
    topics: [
      {
        id: "topic-plans",
        title: "Weekend plans",
        description: "Ideas for Saturday",
        messages: [
          {
            id: "m1",
            author: "Mira",
            text: "Want to check out the new bookshop this weekend?",
            time: "10:18",
          },
          {
            id: "m2",
            author: "You",
            text: "That sounds great. Saturday afternoon?",
            time: "10:22",
          },
        ],
      },
      {
        id: "topic-music",
        title: "Music",
        description: "Songs and recommendations",
        messages: [
          {
            id: "m3",
            author: "Mira",
            text: "I found an album I think you might like.",
            time: "Yesterday",
          },
        ],
      },
    ],
  },
{
  id: "chat-jonah",
  memberIds: ["contact-jonah"],
  name: "Jonah",
  kind: "dm",
  initials: "JO",
  color: "#D26C52",
  topics: [
    {
      id: "topic-project",
      title: "Side project",
      description: "The app idea",
      messages: [
        {
          id: "m4",
          author: "Jonah",
          text: "How is your app prototype coming along?",
          time: "09:04",
        },
      ],
    },
  ],
},
{
  id: "chat-friends",
  memberIds: ["contact-mira", "contact-jonah", "contact-kai"],
  name: "Weekend crew",
  kind: "group",
  initials: "WC",
  color: "#278D82",
  topics: [
    {
      id: "topic-general",
      title: "General",
      description: "The group’s main conversation",
      messages: [
        {
          id: "m5",
          author: "Kai",
          text: "I’ll bring snacks for everyone.",
          time: "11:40",
        },
        {
          id: "m6",
          author: "You",
          text: "I can bring drinks.",
          time: "11:43",
        },
      ],
    },
    {
      id: "topic-location",
      title: "Where to meet",
      description: "Meeting place and directions",
      messages: [],
    },
  ],
},
];

const colors = {
  background: themeColors.background,
  panel: themeColors.surface,
  panelRaised: themeColors.surfaceRaised,
  border: themeColors.border,
  text: themeColors.text,
  secondaryText: themeColors.textMuted,
  mutedText: themeColors.textMuted,
  accent: themeColors.accent,
  ownBubble: themeColors.accentSoft,
  otherBubble: themeColors.surfaceRaised,
};

function currentTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function AppContent() {
  const [isHydrated, setIsHydrated] = useState(false);
  const [chats, setChats] = useState<Chat[]>(initialChats);
  const [screen, setScreen] = useState<Screen>("chats");
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [isAddingTopic, setIsAddingTopic] = useState(false);

  const [contacts, setContacts] = useState<Contact[]>(initialContacts);

  const [isAddingContact, setIsAddingContact] = useState(false);
  // const [newContactName, setNewContactName] = useState(""); // this was for demo

  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const [myPublicKeyHex, setMyPublicKeyHex] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const selectedChat = chats.find((chat) => chat.id === selectedChatId);
  const selectedTopic = selectedChat?.topics.find(
    (topic) => topic.id === selectedTopicId,
  );

  useEffect(() => {
    let active = true;

    void loadOrCreateDeviceKey()
    .then((identity) => {
      if (active) {
        setMyPublicKeyHex(identity.publicKeyHex);
      }
    })
    .catch((error: unknown) => {
      if (active) {
        setIdentityError(
          error instanceof Error ? error.message : "Could not load identity.",
        );
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let stillMounted = true;

    async function loadSavedData() {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);

        if (!stillMounted) return;

        if (stored) {
          const parsed = JSON.parse(stored) as Partial<PersistedAppData>;

          if (
            Array.isArray(parsed.chats) &&
            Array.isArray(parsed.contacts)
          ) {
            setChats(parsed.chats);
            setContacts(parsed.contacts);
          }
        }
      } catch (error) {
        console.warn("Could not load saved WavesLine data:", error);
      } finally {
        if (stillMounted) {
          setIsHydrated(true);
        }
      }
    }

    void loadSavedData();

    return () => {
      stillMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;

    async function saveData() {
      try {
        const data: PersistedAppData = { chats, contacts };
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (error) {
        console.warn("Could not save WavesLine data:", error);
      }
    }

    void saveData();
  }, [chats, contacts, isHydrated]);

  function toggleGroupMember(contactId: string) {
    setSelectedMemberIds((currentIds) =>
    currentIds.includes(contactId)
    ? currentIds.filter((id) => id !== contactId)
    : [...currentIds, contactId],
    );
  }

  async function addContactFromInvite(invite: ContactInvite): Promise<void> {
    const myAccount = await loadAccountIdentity();

    if (myAccount === null) {
      throw new Error("Create or link an account before adding contacts.");
    }

    if (myAccount.accountId === invite.accountId) {
      throw new Error("That invite belongs to this account.");
    }

    if (contacts.some((contact) => contact.id === invite.accountId)) {
      throw new Error("This account is already in your contacts.");
    }

    // Sort the same two account IDs on both participants' installations.
    // This gives both sides a matching local conversation identifier.
    const participantIds = [myAccount.accountId, invite.accountId].sort();
    const directChatId = `dm-${participantIds.join("-")}`;

    const displayName =
    invite.displayName || `Contact ${invite.accountId.slice(4, 12)}`;

    const initials =
    displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase() || "??";

    const contact: Contact = {
      id: invite.accountId,
      accountId: invite.accountId,
      rootPublicKeyHex: invite.rootPublicKeyHex,
      displayName,
    };

    const newChat: Chat = {
      id: directChatId,
      name: displayName,
      kind: "dm",
      memberIds: [invite.accountId],
      initials,
      color: "#278D82",
      topics: [
        {
          id: `topic-general-${directChatId}`,
          title: "General",
          description: "The main conversation",
          messages: [],
        },
      ],
    };

    setContacts((current) => [...current, contact]);
    setChats((current) =>
    current.some((chat) => chat.id === directChatId)
    ? current
    : [newChat, ...current],
    );
  }

  function createGroup() {
    const name = newGroupName.trim();
    if (!name || selectedMemberIds.length === 0) return;

    const now = Date.now();
    const initials =
    name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase() || "GR";

    const newChat: Chat = {
      id: `group-${now}`,
      name,
      kind: "group",
      memberIds: [...selectedMemberIds],
      initials,
      color: "#278D82",
      topics: [
        {
          id: `topic-general-${now}`,
          title: "General",
          description: "The group’s main conversation",
          messages: [],
        },
      ],
    };

    setChats((current) => [newChat, ...current]);
    setNewGroupName("");
    setSelectedMemberIds([]);
    setIsCreatingGroup(false);
    setSelectedChatId(newChat.id);
    setScreen("topics");
  }

  function openChat(chat: Chat) {
    setSelectedChatId(chat.id);
    setScreen("topics");
  }

  function openTopic(topic: Topic) {
    setSelectedTopicId(topic.id);
    setScreen("messages");
  }

  function goBack() {
    if (screen === "messages") {
      setScreen("topics");
      setDraft("");
    } else {
      setScreen("chats");
      setSelectedChatId(null);
    }
  }

  function createTopic() {
    const title = newTopicTitle.trim();

    if (!title || !selectedChat) {
      return;
    }

    const topic: Topic = {
      id: `topic-${Date.now()}`,
      title,
      description: "A new conversation space",
      messages: [],
    };

    setChats((previousChats) =>
    previousChats.map((chat) =>
    chat.id === selectedChat.id
    ? { ...chat, topics: [...chat.topics, topic] }
    : chat,
    ),
    );

    setNewTopicTitle("");
    setIsAddingTopic(false);
    setSelectedTopicId(topic.id);
    setScreen("messages");
  }

  function sendMessage() {
    const text = draft.trim();

    if (!text || !selectedChat || !selectedTopic) {
      return;
    }

    const message: Message = {
      id: `message-${Date.now()}`,
      author: "You",
      text,
      time: currentTime(),
    };

    setChats((previousChats) =>
    previousChats.map((chat) =>
    chat.id !== selectedChat.id
    ? chat
    : {
      ...chat,
      topics: chat.topics.map((topic) =>
      topic.id !== selectedTopic.id
      ? topic
      : { ...topic, messages: [...topic.messages, message] },
      ),
    },
    ),
    );

    setDraft("");
  }

  function sendWebMessage(
    chatId: string,
    topicId: string,
    subtopicId: string | null,
    text: string,
  ) {
    const message = {
      id: `message-${Date.now()}`,
      author: "You",
      text,
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setChats((current) =>
    current.map((chat) => {
      if (chat.id !== chatId) return chat;

      return {
        ...chat,
        topics: chat.topics.map((topic) => {
          if (topic.id !== topicId) return topic;

          if (subtopicId === null) {
            return {
              ...topic,
              messages: [...topic.messages, message],
            };
          }

          return {
            ...topic,
            subtopics: (topic.subtopics ?? []).map((subtopic) =>
            subtopic.id === subtopicId
            ? { ...subtopic, messages: [...subtopic.messages, message] }
            : subtopic,
            ),
          };
        }),
      };
    }),
    );
  }

  if (!isHydrated) {
    return null;
  }

  if (Platform.OS === "web") {
    return (
      <WavesLineWebLayout
      chats={chats}
      onSendMessage={sendWebMessage}
      onImportContact={addContactFromInvite}
      />
    );
  }


  if (screen === "chats") {
    const directChats = chats.filter((chat) => chat.kind === "dm");
    const groupChats = chats.filter((chat) => chat.kind === "group");

    return (
      <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <View style={styles.container}>
      <View style={styles.pageHeader}>
      <Text style={styles.eyebrow}>WAVESLINE IRL · TEXT PROTOTYPE</Text>
      <Text style={styles.pageTitle}>Conversations</Text>
      <Text style={styles.pageSubtitle}>
      Choose a person or group, then open a topic.
      </Text>
      </View>

      <ScrollView contentContainerStyle={styles.listContent}>
      <AccountPanel />
      <View style={styles.actionRow}>
      <Pressable
      style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
      onPress={() => {
        setIsAddingContact((current) => !current);
        setIsCreatingGroup(false);
      }}
      >
      <Text style={styles.actionButtonText}>＋ Add contact</Text>
      </Pressable>

      <Pressable
      style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
      onPress={() => {
        setIsCreatingGroup((current) => !current);
        setIsAddingContact(false);
      }}
      >
      <Text style={styles.actionButtonText}>＋ Create group</Text>
      </Pressable>
      </View>

      {isAddingContact && (
        <ContactExchangePanel onImportContact={addContactFromInvite} />
      )}

      {isCreatingGroup && (
        <View style={styles.newTopicForm}>
        <Text style={styles.formLabel}>CREATE DEMO GROUP</Text>
        <Text style={styles.formHint}>
        Choose at least one contact. You are included automatically.
        </Text>

        <TextInput
        value={newGroupName}
        onChangeText={setNewGroupName}
        placeholder="Group name"
        placeholderTextColor={colors.mutedText}
        style={styles.textInput}
        autoCapitalize="words"
        />

        {contacts.map((contact) => {
          const selected = selectedMemberIds.includes(contact.id);

          return (
            <Pressable
            key={contact.id}
            style={({ pressed }) => [
              styles.memberOption,
              selected && styles.memberOptionSelected,
              pressed && styles.pressed,
            ]}
            onPress={() => toggleGroupMember(contact.id)}
            >
            <View
            style={[
              styles.memberCheckbox,
              selected && styles.memberCheckboxSelected,
            ]}
            >
            <Text style={styles.memberCheckboxMark}>
            {selected ? "✓" : ""}
            </Text>
            </View>
            <Text style={styles.memberName}>{contact.displayName}</Text>
            </Pressable>
          );
        })}

        {identityError ? (
          <Text style={styles.formHint}>Identity error: {identityError}</Text>
        ) : myPublicKeyHex ? (
          <Text selectable style={styles.formHint}>
          My public key: {myPublicKeyHex}
          </Text>
        ) : (
          <Text style={styles.formHint}>Creating device identity…</Text>
        )}

        <View style={styles.formButtons}>
        <Pressable
        style={styles.secondaryButton}
        onPress={() => {
          setIsCreatingGroup(false);
          setNewGroupName("");
          setSelectedMemberIds([]);
        }}
        >
        <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>

        <Pressable
        style={[
          styles.primaryButton,
          selectedMemberIds.length === 0 && styles.buttonDisabled,
        ]}
        disabled={selectedMemberIds.length === 0}
        onPress={createGroup}
        >
        <Text style={styles.primaryButtonText}>Create group</Text>
        </Pressable>
        </View>
        </View>
      )}
      <Text style={styles.sectionTitle}>DIRECT MESSAGES</Text>

      {directChats.map((chat) => (
        <ChatCard key={chat.id} chat={chat} onPress={() => openChat(chat)} />
      ))}

      <Text style={[styles.sectionTitle, styles.groupHeading]}>
      GROUPS
      </Text>

      {groupChats.map((chat) => (
        <ChatCard
        key={chat.id}
        chat={chat}
        onPress={() => openChat(chat)}
        />
      ))}
      </ScrollView>

      <Text style={styles.footerNote}>
      Demo data only · {initialContacts.length} demo contacts · messages are not sent to other people
      </Text>
      </View>
      </SafeAreaView>
    );
  }

  if (!selectedChat) {
    return null;
  }

  if (screen === "topics") {
    return (
      <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <View style={styles.container}>
      <BackHeader onBack={goBack} />

      <View style={styles.pageHeader}>
      <Text style={styles.eyebrow}>
      {selectedChat.kind === "group" ? "GROUP" : "DIRECT MESSAGE"}
      </Text>
      <Text style={styles.pageTitle}>{selectedChat.name}</Text>
      <Text style={styles.pageSubtitle}>
      Pick a topic to keep discussions organized.
      </Text>
      </View>

      <ScrollView contentContainerStyle={styles.listContent}>
      {selectedChat.topics.map((topic) => (
        <TopicCard
        key={topic.id}
        topic={topic}
        onPress={() => openTopic(topic)}
        />
      ))}

      {isAddingTopic ? (
        <View style={styles.newTopicForm}>
        <Text style={styles.formLabel}>NEW TOPIC</Text>
        <TextInput
        value={newTopicTitle}
        onChangeText={setNewTopicTitle}
        placeholder="For example: Trip planning"
        placeholderTextColor={colors.mutedText}
        style={styles.textInput}
        returnKeyType="done"
        onSubmitEditing={createTopic}
        autoFocus
        />
        <View style={styles.formButtons}>
        <Pressable
        style={styles.secondaryButton}
        onPress={() => {
          setIsAddingTopic(false);
          setNewTopicTitle("");
        }}
        >
        <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
        <Pressable style={styles.primaryButton} onPress={createTopic}>
        <Text style={styles.primaryButtonText}>Create topic</Text>
        </Pressable>
        </View>
        </View>
      ) : (
        <Pressable
        style={styles.addTopicButton}
        onPress={() => setIsAddingTopic(true)}
        >
        <Text style={styles.addTopicPlus}>＋</Text>
        <Text style={styles.addTopicText}>Create a topic</Text>
        </Pressable>
      )}
      </ScrollView>
      </View>
      </SafeAreaView>
    );
  }

  if (!selectedChat || !selectedTopic) {
    return null;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
    <StatusBar barStyle="light-content" />
    <KeyboardAvoidingView
    style={styles.container}
    behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
    <BackHeader onBack={goBack} />

    <View style={styles.conversationHeader}>
    <Text style={styles.eyebrow}>{selectedChat.name}</Text>
    <Text style={styles.conversationTitle}>{selectedTopic.title}</Text>
    <Text style={styles.pageSubtitle}>{selectedTopic.description}</Text>
    </View>

    <ScrollView
    style={styles.messageList}
    contentContainerStyle={styles.messageListContent}
    >
    {selectedTopic.messages.length === 0 ? (
      <Text style={styles.emptyMessages}>
      This topic is empty. Send the first message.
      </Text>
    ) : (
      selectedTopic.messages.map((message) => {
        const isOwnMessage = message.author === "You";

        return (
          <View
          key={message.id}
          style={[
            styles.messageRow,
            isOwnMessage ? styles.ownMessageRow : styles.otherMessageRow,
          ]}
          >
          <View
          style={[
            styles.messageBubble,
            isOwnMessage
            ? styles.ownMessageBubble
            : styles.otherMessageBubble,
          ]}
          >
          {!isOwnMessage && (
            <Text style={styles.messageAuthor}>{message.author}</Text>
          )}
          <Text style={styles.messageText}>{message.text}</Text>
          <Text
          style={[
            styles.messageTime,
            isOwnMessage && styles.ownMessageTime,
          ]}
          >
          {message.time}
          </Text>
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
    placeholderTextColor={colors.mutedText}
    style={styles.composerInput}
    multiline
    />
    <Pressable
    accessibilityRole="button"
    accessibilityLabel="Send message"
    style={[
      styles.sendButton,
      !draft.trim() && styles.sendButtonDisabled,
    ]}
    onPress={sendMessage}
    >
    <Text style={styles.sendButtonText}>↑</Text>
    </Pressable>
    </View>
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ChatCard({
  chat,
  onPress,
}: {
  chat: Chat;
  onPress: () => void;
}) {
  return (
    <Pressable
    accessibilityRole="button"
    onPress={onPress}
    style={({ pressed }) => [
      styles.chatCard,
      pressed && styles.pressed,
    ]}
    >
    <View style={[styles.avatar, { backgroundColor: chat.color }]}>
    <Text style={styles.avatarText}>{chat.initials}</Text>
    </View>

    <View style={styles.chatCardText}>
    <Text style={styles.chatName}>{chat.name}</Text>
    <Text style={styles.chatSummary}>
    {chat.topics.length} {chat.topics.length === 1 ? "topic" : "topics"}
    </Text>
    </View>

    <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function TopicCard({
  topic,
  onPress,
}: {
  topic: Topic;
  onPress: () => void;
}) {
  const lastMessage = topic.messages[topic.messages.length - 1];

  return (
    <Pressable
    accessibilityRole="button"
    onPress={onPress}
    style={({ pressed }) => [
      styles.topicCard,
      pressed && styles.pressed,
    ]}
    >
    <View style={styles.topicIcon}>
    <Text style={styles.topicIconText}>#</Text>
    </View>

    <View style={styles.topicCardText}>
    <Text style={styles.topicTitle}>{topic.title}</Text>
    <Text style={styles.topicSummary} numberOfLines={1}>
    {lastMessage ? `${lastMessage.author}: ${lastMessage.text}` : topic.description}
    </Text>
    </View>

    <Text style={styles.topicCount}>{topic.messages.length}</Text>
    </Pressable>
  );
}

function BackHeader({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.backHeader}>
    <Pressable
    accessibilityRole="button"
    accessibilityLabel="Go back"
    onPress={onBack}
    hitSlop={10}
    >
    <Text style={styles.backButton}>‹</Text>
    </Pressable>
    <Text style={styles.backHeaderLabel}>BACK</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pageHeader: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 20,
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  pageTitle: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "700",
  },
  pageSubtitle: {
    color: colors.secondaryText,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 24,
  },
  sectionTitle: {
    color: colors.mutedText,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    marginBottom: 10,
    marginLeft: 4,
  },
  groupHeading: {
    marginTop: 24,
  },
  chatCard: {
    alignItems: "center",
    backgroundColor: colors.panel,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 10,
    minHeight: 76,
    paddingHorizontal: 14,
  },
  avatar: {
    alignItems: "center",
    borderRadius: 18,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  avatarText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  chatCardText: {
    flex: 1,
    marginLeft: 13,
  },
  chatName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
  chatSummary: {
    color: colors.secondaryText,
    fontSize: 13,
    marginTop: 4,
  },
  chevron: {
    color: colors.mutedText,
    fontSize: 28,
    paddingHorizontal: 4,
  },
  footerNote: {
    color: colors.mutedText,
    fontSize: 11,
    paddingBottom: 12,
    textAlign: "center",
  },
  backHeader: {
    alignItems: "center",
    flexDirection: "row",
    height: 48,
    paddingHorizontal: 20,
  },
  backButton: {
    color: colors.text,
    fontSize: 36,
    lineHeight: 38,
  },
  backHeaderLabel: {
    color: colors.secondaryText,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    marginLeft: 10,
  },
  topicCard: {
    alignItems: "center",
    backgroundColor: colors.panel,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 10,
    minHeight: 78,
    paddingHorizontal: 14,
  },
  topicIcon: {
    alignItems: "center",
    backgroundColor: colors.panelRaised,
    borderRadius: 13,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  topicIconText: {
    color: colors.accent,
    fontSize: 22,
    fontWeight: "700",
  },
  topicCardText: {
    flex: 1,
    marginLeft: 12,
  },
  topicTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "600",
  },
  topicSummary: {
    color: colors.secondaryText,
    fontSize: 12,
    marginTop: 5,
  },
  topicCount: {
    color: colors.mutedText,
    fontSize: 12,
    paddingLeft: 8,
  },
  addTopicButton: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 14,
    borderStyle: "dashed",
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 4,
    minHeight: 54,
  },
  addTopicPlus: {
    color: colors.accent,
    fontSize: 22,
    marginRight: 8,
  },
  addTopicText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  newTopicForm: {
    backgroundColor: colors.panel,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 4,
    padding: 14,
  },
  formLabel: {
    color: colors.secondaryText,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.1,
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: colors.panelRaised,
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.text,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  formButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 12,
  },
  secondaryButton: {
    justifyContent: "center",
    marginRight: 10,
    paddingHorizontal: 12,
  },
  secondaryButtonText: {
    color: colors.secondaryText,
    fontSize: 13,
    fontWeight: "600",
  },
  primaryButton: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    justifyContent: "center",
    minHeight: 40,
    paddingHorizontal: 14,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 13,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.75,
  },
  conversationHeader: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingHorizontal: 20,
    paddingBottom: 16,
    paddingTop: 8,
  },
  conversationTitle: {
    color: colors.text,
    fontSize: 23,
    fontWeight: "700",
  },
  messageList: {
    flex: 1,
  },
  messageListContent: {
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  emptyMessages: {
    color: colors.mutedText,
    fontSize: 14,
    marginTop: 32,
    textAlign: "center",
  },
  messageRow: {
    flexDirection: "row",
    marginBottom: 12,
  },
  ownMessageRow: {
    justifyContent: "flex-end",
  },
  otherMessageRow: {
    justifyContent: "flex-start",
  },
  messageBubble: {
    borderRadius: 16,
    maxWidth: "84%",
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 8,
  },
  ownMessageBubble: {
    backgroundColor: colors.ownBubble,
    borderBottomRightRadius: 5,
  },
  otherMessageBubble: {
    backgroundColor: colors.otherBubble,
    borderBottomLeftRadius: 5,
  },
  messageAuthor: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 4,
  },
  messageText: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
  },
  messageTime: {
    alignSelf: "flex-end",
    color: colors.mutedText,
    fontSize: 10,
    marginTop: 5,
  },
  ownMessageTime: {
    color: "#B4D8D0",
  },
  composer: {
    alignItems: "flex-end",
    backgroundColor: colors.panel,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  composerInput: {
    backgroundColor: colors.panelRaised,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    maxHeight: 110,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  sendButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    marginLeft: 9,
    width: 44,
  },
  sendButtonDisabled: {
    opacity: 0.45,
  },
  sendButtonText: {
    color: colors.background,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 26,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 18,
  },
  actionButton: {
    alignItems: "center",
    backgroundColor: colors.panelRaised,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
  },
  actionButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  formHint: {
    color: colors.secondaryText,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  memberOption: {
    alignItems: "center",
    backgroundColor: colors.panelRaised,
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 10,
  },
  memberOptionSelected: {
    borderColor: colors.accent,
  },
  memberCheckbox: {
    alignItems: "center",
    borderColor: colors.mutedText,
    borderRadius: 5,
    borderWidth: 1,
    height: 20,
    justifyContent: "center",
    marginRight: 10,
    width: 20,
  },
  memberCheckboxSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  memberCheckboxMark: {
    color: colors.background,
    fontSize: 13,
    fontWeight: "800",
  },
  memberName: {
    color: colors.text,
    fontSize: 14,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
});

export default function App() {
  return (
    <SafeAreaProvider>
    <AppContent />
    </SafeAreaProvider>
  );
}
