import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Chat, Contact, PersistedAppData } from "../App";
import { LocalDataStore } from "./localDataStore";
export function useLocalData(initial: PersistedAppData) {
    const storeRef = useRef<LocalDataStore | null>(null);
    if (!storeRef.current) storeRef.current = new LocalDataStore(AsyncStorage, initial);
    const store = storeRef.current;
    const [data, setData] = useState(initial);
    const [isHydrated, setIsHydrated] = useState(false);
    const [storageError, setStorageError] = useState<string | null>(null);
    useEffect(() => {
        let active = true;
        const unsubscribe = store.subscribe((next) => { if (active) setData(next); });
        void store.load().then(() => {
            if (active) { setData(store.current); setIsHydrated(true); }
        }).catch((e: unknown) => { if (active) setStorageError(e instanceof Error ? e.message : "Local data could not load."); });
        return () => { active = false; unsubscribe(); };
    }, [store]);
    const mutate = useCallback(async (change: (current: PersistedAppData) => PersistedAppData) => {
        try { await store.update(change); setStorageError(null); }
        catch (e: unknown) { setStorageError(e instanceof Error ? e.message : "Local data could not save."); throw e; }
    }, [store]);
    const setChats: Dispatch<SetStateAction<Chat[]>> = useCallback((change: SetStateAction<Chat[]>) => {
        void mutate((current) => ({ ...current, chats: typeof change === "function" ? change(current.chats) : change }))
        .catch((e: unknown) => console.warn("Chat save failed:", e));
    }, [mutate]);
    const setContacts: Dispatch<SetStateAction<Contact[]>> = useCallback((change: SetStateAction<Contact[]>) => {
        void mutate((current) => ({ ...current, contacts: typeof change === "function" ? change(current.contacts) : change }))
        .catch((e: unknown) => console.warn("Contact save failed:", e));
    }, [mutate]);
    return { chats: data.chats, contacts: data.contacts, setChats, setContacts,
        isHydrated, storageError, mutate, store };
}
