import { useEffect, useMemo, useRef, useState } from "react";
import type { Message } from "../App";
import { LivePeer } from "./livePeer";
import type { LiveState } from "./livePeer";
import { createPeer } from "./rtc";
import { fingerprint, randomId, signingIdentity, verify } from "./auth";
import { appendText, dmId, markDelivery } from "./protocol";
import type { Thread } from "./protocol";
import { LocalDataStore } from "./localDataStore";
export function useLiveMessaging(store: LocalDataStore) {
    const mounted = useRef(true);
    const [state, setState] = useState<LiveState>({ phase: "idle", peerAccountId: null, detail: "No live connection." });
    const controller = useMemo(() => new LivePeer({
        createPeer, identity: signingIdentity, randomId, fingerprint, verify,
        onState: (next) => { if (mounted.current) setState(next); },
                                                  onIncoming: async (packet, contact) => {
                                                      await store.update((current) => {
                                                          const savedContact = current.contacts.find((c) => c.id === contact.id && c.rootPublicKeyHex === contact.rootPublicKeyHex);
                                                          if (!savedContact) throw new Error("Contact identity is no longer trusted locally.");
                                                          return appendText(current, packet, savedContact, packet.toAccountId, false);
                                                      });
                                                  },
                                                  onOutgoing: async (packet, contact) => {
                                                      await store.update((current) => {
                                                          const savedContact = current.contacts.find((c) => c.id === contact.id && c.rootPublicKeyHex === contact.rootPublicKeyHex);
                                                          if (!savedContact) throw new Error("Contact identity is no longer trusted locally.");
                                                          return appendText(current, packet, savedContact, packet.fromAccountId, true);
                                                      });
                                                  },
                                                  onDelivery: async (packet, contact, delivery) => {
                                                      await store.update((current) => markDelivery(current, dmId(packet.fromAccountId, contact.id), packet.id, delivery));
                                                  },
    }), [store]);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; controller.close(); };
    }, [controller]);
    const send = async (chatId: string, topicId: string, subtopicId: string | null, text: string) => {
        const chat = store.current.chats.find((c) => c.id === chatId);
        const topic = chat?.topics.find((t) => t.id === topicId);
        const subtopic = subtopicId === null ? null : topic?.subtopics?.find((s) => s.id === subtopicId);
        if (!chat || !topic || (subtopicId !== null && !subtopic) || !text.trim()) throw new Error("Choose a valid thread and enter a message.");
        const contact = chat.kind === "dm" ? store.current.contacts.find((c) => c.id === chat.memberIds[0]) : undefined;
        if (contact?.accountId && contact.rootPublicKeyHex) {
            const describe = (t: Thread): Thread => ({ id: t.id, title: t.title, description: t.description });
            await controller.send(contact.id, describe(topic), subtopic ? describe(subtopic) : null, text);
            return;
        }
        // Existing demo chats and groups remain local; never claim those messages were delivered.
        const message: Message = { id: await randomId(), author: "You", text: text.trim(),
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), delivery: "local" };
            await store.update((current) => ({ ...current, chats: current.chats.map((c) => c.id !== chatId ? c : {
                ...c, topics: c.topics.map((t) => t.id !== topicId ? t : subtopicId === null
                ? { ...t, messages: [...t.messages, message] }
                : { ...t, subtopics: t.subtopics?.map((s) => s.id !== subtopicId ? s : { ...s, messages: [...s.messages, message] }) }),
            }) }));
    };
    return { controller, state, send };
}
