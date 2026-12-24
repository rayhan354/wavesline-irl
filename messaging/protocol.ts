import type { Chat, Contact, Message, PersistedAppData } from "../App";
import type { DeviceCertificate } from "../identity/types";

export const DATA_KEY = "wavesline:local-data:v1";
export const CHANNEL_LABEL = "wavesline-text-v1";
export const MAX_WIRE_BYTES = 16 * 1024;
export const MAX_TEXT_LENGTH = 2000;
export type Delivery = "local" | "pending" | "delivered" | "unconfirmed";
export type Thread = { id: string; title: string; description: string };
export type TextPacket = {
    version: 1;
    kind: "text";
    sessionId: string;
    id: string;
    fromAccountId: string;
    toAccountId: string;
    sentAt: number;
    text: string;
    topic: Thread;
    subtopic: Thread | null;
};
export type AckPacket = {
    version: 1;
    kind: "ack";
    sessionId: string;
    id: string;
    fromAccountId: string;
    toAccountId: string;
};
export type Packet = TextPacket | AckPacket;
export type Credential =
| { kind: "root"; publicKeyHex: string }
| { kind: "device"; publicKeyHex: string; certificate: DeviceCertificate };
export type Signal = {
    version: 1;
    kind: "wavesline-live-signal";
    sessionId: string;
    createdAt: number;
    fromAccountId: string;
    toAccountId: string;
    rootPublicKeyHex: string;
    credential: Credential;
    description: { type: "offer" | "answer"; sdp: string };
    replyTo: string | null;
    signatureHex: string;
};
export type UnsignedSignal = Omit<Signal, "signatureHex">;

export function record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function hex(value: unknown, bytes: number): value is string {
    return typeof value === "string" && new RegExp(`^[0-9a-f]{${bytes * 2}}$`).test(value);
}
export function accountId(value: unknown): value is string {
    return typeof value === "string" && /^wl1_[0-9a-f]{64}$/.test(value);
}
function thread(value: unknown): value is Thread {
    return record(value) && typeof value.id === "string" &&
    /^[A-Za-z0-9:_-]{1,320}$/.test(value.id) &&
    typeof value.title === "string" && value.title.trim().length > 0 && value.title.length <= 80 &&
    typeof value.description === "string" && value.description.length <= 240;
}
export function parsePacket(text: string): Packet {
    if (new TextEncoder().encode(text).length > MAX_WIRE_BYTES) throw new Error("Incoming packet is too large.");
    const v: unknown = JSON.parse(text);
    if (!record(v) || v.version !== 1 || !hex(v.sessionId, 16) || !hex(v.id, 16) ||
        !accountId(v.fromAccountId) || !accountId(v.toAccountId)) throw new Error("Invalid message envelope.");
    if (v.kind === "ack") return v as AckPacket;
    if (v.kind !== "text" || typeof v.text !== "string" || !v.text.trim() || v.text.length > MAX_TEXT_LENGTH ||
        !Number.isSafeInteger(v.sentAt) || (v.sentAt as number) <= 0 || !thread(v.topic) ||
        (v.subtopic !== null && !thread(v.subtopic))) throw new Error("Invalid text packet.");
    return v as TextPacket;
}
export function certificateShape(value: unknown): value is DeviceCertificate {
    return record(value) && value.schemaVersion === 1 && accountId(value.accountId) &&
    hex(value.devicePublicKeyHex, 32) && value.deviceId === `ed25519:${value.devicePublicKeyHex}` &&
    hex(value.requestNonceHex, 32) && Number.isSafeInteger(value.issuedAt) && (value.issuedAt as number) > 0 &&
    hex(value.signatureHex, 64);
}
export function parseSignal(text: string): Signal {
    if (text.length > 128 * 1024) throw new Error("Connection package is too large.");
    const v: unknown = JSON.parse(text);
    if (!record(v) || v.version !== 1 || v.kind !== "wavesline-live-signal" || !hex(v.sessionId, 16) ||
        !Number.isSafeInteger(v.createdAt) || !accountId(v.fromAccountId) || !accountId(v.toAccountId) ||
        !hex(v.rootPublicKeyHex, 32) || !hex(v.signatureHex, 64) || !record(v.description) ||
        !["offer", "answer"].includes(String(v.description.type)) || typeof v.description.sdp !== "string" ||
        v.description.sdp.length > 96 * 1024 || !/^a=fingerprint:sha-256 [0-9A-Fa-f:]+\r?$/m.test(v.description.sdp) ||
        !record(v.credential) || !hex(v.credential.publicKeyHex, 32)) throw new Error("Invalid connection package.");
    if (v.credential.kind !== "root" &&
        !(v.credential.kind === "device" && certificateShape(v.credential.certificate))) throw new Error("Invalid signing credential.");
    if ((v.description.type === "offer" && v.replyTo !== null) ||
        (v.description.type === "answer" && !hex(v.replyTo, 32))) throw new Error("Invalid offer/answer binding.");
    return v as Signal;
}
export function certificateBytes(c: DeviceCertificate): Uint8Array {
    return new TextEncoder().encode([
        "wavesline-device-certificate-v1", c.accountId, c.deviceId,
        c.devicePublicKeyHex.toLowerCase(), c.requestNonceHex.toLowerCase(), String(c.issuedAt),
    ].join("\n"));
}
export function signalText(s: UnsignedSignal): string {
    const credential = s.credential.kind === "root"
    ? ["root", s.credential.publicKeyHex]
    : ["device", s.credential.publicKeyHex,
    s.credential.certificate.schemaVersion, s.credential.certificate.accountId,
    s.credential.certificate.deviceId, s.credential.certificate.devicePublicKeyHex,
    s.credential.certificate.requestNonceHex, s.credential.certificate.issuedAt,
    s.credential.certificate.signatureHex];
    return JSON.stringify([
        "wavesline-live-signal-v1", s.version, s.kind, s.sessionId, s.createdAt,
        s.fromAccountId, s.toAccountId, s.rootPublicKeyHex, credential,
        s.description.type, s.description.sdp, s.replyTo,
    ]);
}
export function signedSignalText(s: Signal): string {
    return JSON.stringify([signalText(s), s.signatureHex]);
}
export function dmId(me: string, peer: string): string {
    return `dm-${[me, peer].sort().join("-")}`;
}
export function appendText(data: PersistedAppData, packet: TextPacket, contact: Contact,
                           me: string, outgoing: boolean): PersistedAppData {
                               const id = dmId(me, contact.id);
                               let chat = data.chats.find((c) => c.id === id);
                               const message: Message = {
                                   id: packet.id, author: outgoing ? "You" : contact.displayName, text: packet.text,
                                   time: new Date(packet.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                                   senderAccountId: packet.fromAccountId, sentAt: packet.sentAt,
                                   delivery: outgoing ? "pending" : "delivered",
                               };
                               if (!chat) {
                                   chat = { id, kind: "dm", name: contact.displayName, memberIds: [contact.id],
                                       initials: contact.displayName.slice(0, 2).toUpperCase(), color: "#278D82", topics: [] };
                               }
                               // Re-ACK exact retransmissions only. Reusing an ID for different content is invalid.
                               for (const t of chat.topics) {
                                   const rows = [
                                       ...t.messages.map((m) => ({ m, subId: null as string | null })),
                                       ...(t.subtopics ?? []).flatMap((s) => s.messages.map((m) => ({ m, subId: s.id }))),
                                   ];
                                   for (const { m, subId } of rows) {
                                       if (m.id !== packet.id) continue;
                                       if (m.text !== packet.text || m.senderAccountId !== packet.fromAccountId ||
                                           m.sentAt !== packet.sentAt || t.id !== packet.topic.id ||
                                           subId !== (packet.subtopic?.id ?? null)) {
                                           throw new Error("Message ID was reused with conflicting content.");
                                           }
                                           return data;
                                   }
                               }
                               const existingTopic = chat.topics.find((t) => t.id === packet.topic.id);
                               const topic = existingTopic ?? { ...packet.topic, messages: [] };
                               const updatedTopic = packet.subtopic === null
                               ? { ...topic, messages: [...topic.messages, message] }
                               : { ...topic, subtopics: (() => {
                                   const subtopics = topic.subtopics ?? [];
                                   const sub = subtopics.find((s) => s.id === packet.subtopic!.id) ?? { ...packet.subtopic!, messages: [] };
                                   const nextSub = { ...sub, messages: [...sub.messages, message] };
                                   return subtopics.some((s) => s.id === sub.id)
                                   ? subtopics.map((s) => s.id === sub.id ? nextSub : s) : [...subtopics, nextSub];
                               })() };
                               const updated: Chat = { ...chat, topics: existingTopic
                                   ? chat.topics.map((t) => t.id === updatedTopic.id ? updatedTopic : t)
                                   : [...chat.topics, updatedTopic] };
                                   return { ...data, chats: data.chats.some((c) => c.id === id)
                                       ? data.chats.map((c) => c.id === id ? updated : c) : [updated, ...data.chats] };
                           }
                           export function markDelivery(data: PersistedAppData, chatId: string, messageId: string,
                                                        delivery: Delivery): PersistedAppData {
                                                            const update = (m: Message): Message => m.id !== messageId || m.delivery === "delivered"
                                                            ? m : { ...m, delivery };
                                                            return { ...data, chats: data.chats.map((c) => c.id !== chatId ? c : {
                                                                ...c, topics: c.topics.map((t) => ({ ...t, messages: t.messages.map(update),
                                                                    subtopics: t.subtopics?.map((s) => ({ ...s, messages: s.messages.map(update) })),
                                                                })),
                                                            }) };
                                                        }

                                                        export function deliveryLabel(message: Message): string {
                                                            if (message.author !== "You") return "";
                                                            switch (message.delivery) {
                                                                case "pending": return "Sending";
                                                                case "delivered": return "Delivered";
                                                                case "unconfirmed": return "Unconfirmed";
                                                                case "local": return "Local only";
                                                                default: return "";
                                                            }
                                                        }
