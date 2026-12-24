import type { PersistedAppData, Message } from "../App";
import { DATA_KEY } from "./protocol";
export interface Storage {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<unknown>;
}
export class LocalDataStore {
    private data: PersistedAppData;
    private queue: Promise<unknown> = Promise.resolve();
    private loadPromise: Promise<void> | null = null;
    private ready = false;
    private listeners = new Set<(data: PersistedAppData) => void>();
    constructor(private storage: Storage, initial: PersistedAppData) { this.data = initial; }
    get current() { return this.data; }
    subscribe(listener: (data: PersistedAppData) => void) {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }
    load(): Promise<void> {
        if (this.loadPromise) return this.loadPromise;
        this.loadPromise = (async () => {
            const raw = await this.storage.getItem(DATA_KEY);
            if (raw !== null) {
                const parsed = JSON.parse(raw) as PersistedAppData;
                if (!parsed || !Array.isArray(parsed.chats) || !Array.isArray(parsed.contacts)) {
                    throw new Error("Saved local data is invalid; it was not overwritten.");
                }
                const recover = (m: Message): Message => m.delivery === "pending" ? { ...m, delivery: "unconfirmed" } : m;
                this.data = { ...parsed, chats: parsed.chats.map((c) => ({ ...c,
                    topics: c.topics.map((t) => ({ ...t, messages: t.messages.map(recover),
                        subtopics: t.subtopics?.map((s) => ({ ...s, messages: s.messages.map(recover) })),
                    })),
                })) };
            }
            this.ready = true;
            this.listeners.forEach((listener) => listener(this.data));
        })();
        return this.loadPromise;
    }
    update(change: (current: PersistedAppData) => PersistedAppData): Promise<void> {
        const operation = this.queue.then(async () => {
            await this.load();
            if (!this.ready) throw new Error("Local data has not loaded.");
            const next = change(this.data);
            if (next === this.data) return;
            await this.storage.setItem(DATA_KEY, JSON.stringify(next));
            this.data = next;
            this.listeners.forEach((listener) => listener(next));
        });
        this.queue = operation.catch(() => undefined);
        return operation;
    }
}
