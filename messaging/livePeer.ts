import type { Contact } from "../App";
import type { AccountIdentity } from "../identity/types";
import { CHANNEL_LABEL, MAX_WIRE_BYTES, parsePacket } from "./protocol";
import type { Credential, Signal, UnsignedSignal, TextPacket, Thread } from "./protocol";
import type { Peer, Channel } from "./rtc.contract";

// Native promise rejections can be plain objects rather than JavaScript Errors.
function errorDetail(error: unknown): string {
    if (typeof error === "string") return error;
    if (error && typeof error === "object") {
        const value = error as { name?: unknown; code?: unknown; message?: unknown };
        const name = typeof value.name === "string" ? value.name : "";
        const code = typeof value.code === "string" || typeof value.code === "number" ? String(value.code) : "";
        const message = typeof value.message === "string" ? value.message : "";
        const prefix = [name, code].filter(Boolean).join(" / ");
        if (message) return prefix ? `${prefix}: ${message}` : message;
        if (prefix) return prefix;
    }
    return "Unknown connection error.";
}

// Browser unlimited values are null; Android libwebrtc also uses -1.
// Zero and every other explicit limit must still be rejected.
function unlimited(limit: number | null | undefined): boolean {
    return limit == null || limit === -1;
}

export type LiveState = {
    phase: "idle" | "preparing" | "waiting" | "connecting" | "connected" | "disconnected" | "failed";
    peerAccountId: string | null;
    detail: string;
};
export type Identity = {
    account: AccountIdentity;
    credential: Credential;
    sign(s: UnsignedSignal): Promise<Signal>;
};
type Active = {
    generation: number; peer: Peer; channel: Channel | null; contact: Contact;
    identity: Identity; sessionId: string; offer: Signal | null; offerHash: string | null;
    role: "offerer" | "answerer"; authorized: boolean;
    cancelGather?: () => void;
};
type Pending = { timer: ReturnType<typeof setTimeout> | null; active: Active; packet: TextPacket };
export type LiveDependencies = {
    createPeer(): Peer;
    identity(): Promise<Identity>;
    randomId(): Promise<string>;
    fingerprint(s: Signal): Promise<string>;
    verify(json: string, expected: { me: string; peer: string; rootPublicKeyHex: string }): Promise<Signal>;
    onState(state: LiveState): void;
    onIncoming(packet: TextPacket, contact: Contact): Promise<void>;
    onOutgoing(packet: TextPacket, contact: Contact): Promise<void>;
    onDelivery(packet: TextPacket, contact: Contact, state: "delivered" | "unconfirmed"): Promise<void>;
};
export class LivePeer {
    private active: Active | null = null;
    private generation = 0;
    private preparing = false;
    private receiveQueue: Promise<unknown> = Promise.resolve();
    private pending = new Map<string, Pending>();
    private usedOffers = new Set<string>();
    private connectionTimer: ReturnType<typeof setTimeout> | null = null;
    state: LiveState = { phase: "idle", peerAccountId: null, detail: "No live connection." };
    constructor(private deps: LiveDependencies) {}
    private publish(phase: LiveState["phase"], detail: string, peerAccountId = this.active?.contact.id ?? null) {
        this.state = { phase, detail, peerAccountId }; this.deps.onState(this.state);
    }
    private current(a: Active) { return this.active === a && a.generation === this.generation; }
    private requireCurrent(a: Active) {
        if (!this.current(a)) throw new Error("Connection setup was cancelled.");
    }
    private summary(a: Active): string {
        const extra = a.peer as Peer & { iceConnectionState?: string; signalingState?: string };
        const sdp = a.peer.localDescription?.sdp ?? "";
        const counts = { host: 0, srflx: 0, prflx: 0, relay: 0 };
        for (const match of sdp.matchAll(/^a=candidate:[^\r\n]*\btyp (host|srflx|prflx|relay)\b/gm)) {
            counts[match[1] as keyof typeof counts]++;
        }
        // Do not expose candidate addresses, SDP, identities, or signing material.
        return `connection=${a.peer.connectionState}; ICE=${extra.iceConnectionState ?? "unknown"}; ` +
        `gathering=${a.peer.iceGatheringState}; signaling=${extra.signalingState ?? "unknown"}; ` +
        `channel=${a.channel?.readyState ?? "none"}; candidates host=${counts.host}, ` +
        `srflx=${counts.srflx}, prflx=${counts.prflx}, relay=${counts.relay}`;
    }
    private async begin(contact: Contact): Promise<{ identity: Identity; generation: number }> {
        if (this.active || this.preparing) throw new Error("Disconnect the current connection before starting another.");
        if (!contact.accountId || !contact.rootPublicKeyHex || contact.id !== contact.accountId) {
            throw new Error("Choose an imported account contact, not a demo contact.");
        }
        this.preparing = true;
        const generation = ++this.generation;
        this.publish("preparing", "Preparing account and connection…", contact.id);
        const identity = await this.deps.identity();
        if (generation !== this.generation) throw new Error("Connection setup was cancelled.");
        if (identity.account.accountId === contact.id) throw new Error("Cannot connect to the same account.");
        return { identity, generation };
    }
    private makeActive(contact: Contact, identity: Identity, generation: number, sessionId: string,
        role: Active["role"]): Active {
            const peer = this.deps.createPeer();
            const a: Active = { generation, peer, channel: null, contact: { ...contact }, identity,
            sessionId, offer: null, offerHash: null, role, authorized: false };
            this.active = a;
            peer.onconnectionstatechange = () => {
                if (!this.current(a)) return;
                if (peer.connectionState === "failed" || peer.connectionState === "closed") {
                    this.close(`Connection failed or closed. ${this.summary(a)}. Exchange a fresh offer to reconnect.`, "failed");
                } else if (peer.connectionState === "disconnected") {
                    this.publish("disconnected", "Connection interrupted; delivery is unconfirmed.");
                } else if (peer.connectionState === "connected") this.activate(a);
            };
                peer.ondatachannel = ({ channel }) => {
                    if (!this.current(a) || a.role !== "answerer" || a.channel) { channel.close(); return; }
                    try { this.attach(a, channel); }
                    catch (error) {
                        if (this.current(a)) this.close(`Incoming data channel rejected: ${errorDetail(error)}. ${this.summary(a)}`, "failed");
                    }
                };
                return a;
        }
        private attach(a: Active, channel: Channel) {
            if (channel.label !== CHANNEL_LABEL || !channel.ordered ||
                !unlimited(channel.maxRetransmits) || !unlimited(channel.maxPacketLifeTime)) {
                const reason = `Expected the WavesLine reliable ordered channel; ordered=${channel.ordered}, ` +
                `maxRetransmits=${String(channel.maxRetransmits)}, maxPacketLifeTime=${String(channel.maxPacketLifeTime)}.`;
            channel.close(); throw new Error(reason);
                }
                a.channel = channel;
                channel.onopen = () => { if (this.current(a)) this.activate(a); };
                channel.onclose = () => { if (this.current(a)) this.close("Peer disconnected. Exchange a new offer to reconnect."); };
                channel.onerror = () => { if (this.current(a)) this.close(`Data channel failed. ${this.summary(a)}`, "failed"); };
                channel.onmessage = (event) => {
                    if (!this.current(a) || !a.authorized || typeof event.data !== "string") return;
                    const raw = event.data;
                    this.receiveQueue = this.receiveQueue.then(async () => {
                        if (!this.current(a)) return;
                        const packet = parsePacket(raw);
                        if (packet.sessionId !== a.sessionId || packet.fromAccountId !== a.contact.id ||
                            packet.toAccountId !== a.identity.account.accountId) throw new Error("Packet does not match the authenticated session.");
                        if (packet.kind === "ack") {
                            const pending = this.pending.get(packet.id);
                            if (!pending || pending.active !== a) return;
                            if (pending.timer) clearTimeout(pending.timer);
                            // Keep delivery monotonic if timeout/close races with this receipt.
                            await this.deps.onDelivery(pending.packet, a.contact, "delivered");
                            this.pending.delete(packet.id);
                            return;
                        }
                        await this.deps.onIncoming(packet, a.contact);
                        if (!this.current(a) || channel.readyState !== "open") return;
                        channel.send(JSON.stringify({ version: 1, kind: "ack", sessionId: a.sessionId, id: packet.id,
                            fromAccountId: a.identity.account.accountId, toAccountId: a.contact.id }));
                    }).catch((e: unknown) => {
                        if (this.current(a)) this.publish(this.state.phase,
                            `Message was not acknowledged: ${e instanceof Error ? e.message : "receive failed"}`);
                    });
                };
                this.activate(a);
        }
        private activate(a: Active) {
            if (!this.current(a) || !a.authorized || a.channel?.readyState !== "open" ||
                a.peer.connectionState === "disconnected") return;
            if (this.connectionTimer) { clearTimeout(this.connectionTimer); this.connectionTimer = null; }
            this.publish("connected", "Authenticated live connection · encrypted WebRTC text channel.");
        }
        private async gather(a: Active) {
            this.requireCurrent(a);
            if (a.peer.iceGatheringState === "complete") return;
            await new Promise<void>((resolve, reject) => {
                let finished = false;
                // Some browsers take about 40 seconds to finish gathering across all interfaces.
                const timeout = setTimeout(() => finish(new Error(
                    `ICE gathering timed out after 60 seconds. ${this.summary(a)}. Check network/STUN reachability or try another network.`,
                )), 60000);
                const finish = (error?: Error) => {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timeout); a.peer.onicegatheringstatechange = null;
                    a.cancelGather = undefined;
                    if (error) reject(error); else resolve();
                };
                    a.cancelGather = () => finish(new Error("Connection setup was cancelled."));
                    a.peer.onicegatheringstatechange = () => {
                        if (!this.current(a)) finish(new Error("Connection setup was cancelled."));
                        else if (a.peer.iceGatheringState === "complete") finish();
                    };
                        if (a.peer.iceGatheringState === "complete") finish();
            });
                this.requireCurrent(a);
        }
        private unsigned(a: Active, type: "offer" | "answer", replyTo: string | null): UnsignedSignal {
            const description = a.peer.localDescription;
            if (!description?.sdp || description.type !== type) throw new Error("Missing local WebRTC description.");
            return { version: 1, kind: "wavesline-live-signal", sessionId: a.sessionId, createdAt: Date.now(),
                fromAccountId: a.identity.account.accountId, toAccountId: a.contact.id,
                rootPublicKeyHex: a.identity.account.rootPublicKeyHex.toLowerCase(), credential: a.identity.credential,
                description: { type, sdp: description.sdp }, replyTo };
        }
        private watchConnect(a: Active) {
            if (!this.current(a) || this.state.phase === "connected") return;
            this.connectionTimer = setTimeout(() => {
                if (this.current(a) && this.state.phase !== "connected") {
                    this.close(`Direct connection timed out. ${this.summary(a)}. Check that the answer was applied; a firewall or NAT may require a TURN relay.`, "failed");
                }
            }, a.role === "answerer" ? 3 * 60 * 1000 : 45000);
        }
        async createOffer(contact: Contact): Promise<string> {
            let generation: number | null = null;
            let step = "checking current connection";
            try {
                if (this.active || this.preparing) throw new Error("Disconnect before creating another offer.");
                generation = this.generation + 1;
                step = "loading account signing identity";
                const prepared = await this.begin(contact);
                step = "generating session ID";
                const sessionId = await this.deps.randomId();
                if (prepared.generation !== this.generation) throw new Error("Connection setup was cancelled.");
                step = "creating WebRTC peer";
                const a = this.makeActive(contact, prepared.identity, prepared.generation, sessionId, "offerer");
                step = "creating reliable data channel";
                this.attach(a, a.peer.createDataChannel(CHANNEL_LABEL, { ordered: true }));
                step = "creating WebRTC offer";
                const offer = await a.peer.createOffer(); this.requireCurrent(a);
                step = "setting local offer description";
                await a.peer.setLocalDescription(offer);
                step = "gathering ICE candidates";
                this.publish("preparing", "Gathering ICE candidates; this can take up to 60 seconds…");
                await this.gather(a);
                step = "signing complete offer";
                const signed = await a.identity.sign(this.unsigned(a, "offer", null)); this.requireCurrent(a);
                step = "hashing signed offer";
                a.offerHash = await this.deps.fingerprint(signed); this.requireCurrent(a);
                a.offer = signed;
                this.preparing = false;
                this.publish("waiting", "Copy the signed offer to the selected contact; paste their answer here.");
                return JSON.stringify(signed, null, 2);
            } catch (e) {
                const failure = new Error(`Offer setup failed at ${step}: ${errorDetail(e)}`);
                if (generation === this.generation) this.close(failure.message, "failed");
                throw failure;
            }
        }
        async acceptOffer(contact: Contact, json: string): Promise<string> {
            let generation: number | null = null;
            let step = "checking current connection";
            try {
                if (this.active || this.preparing) throw new Error("Disconnect before accepting another offer.");
                generation = this.generation + 1;
                step = "loading account signing identity";
                const prepared = await this.begin(contact);
                step = "verifying signed offer";
                const offer = await this.deps.verify(json, { me: prepared.identity.account.accountId,
                    peer: contact.id, rootPublicKeyHex: contact.rootPublicKeyHex! });
                if (offer.description.type !== "offer") throw new Error("Paste an offer, not an answer.");
                const offerHash = await this.deps.fingerprint(offer);
                if (prepared.generation !== this.generation) throw new Error("Connection setup was cancelled.");
                if (this.usedOffers.has(offerHash)) throw new Error("This offer was already used. Ask for a fresh offer.");
                step = "creating WebRTC peer";
                const a = this.makeActive(contact, prepared.identity, prepared.generation, offer.sessionId, "answerer");
                a.offer = offer; a.offerHash = offerHash;
                step = "setting remote offer description";
                await a.peer.setRemoteDescription(offer.description); this.requireCurrent(a);
                step = "creating WebRTC answer";
                const answer = await a.peer.createAnswer(); this.requireCurrent(a);
                step = "setting local answer description";
                await a.peer.setLocalDescription(answer);
                step = "gathering ICE candidates";
                this.publish("preparing", "Gathering ICE candidates; this can take up to 60 seconds…");
                await this.gather(a);
                step = "signing complete answer";
                const signed = await a.identity.sign(this.unsigned(a, "answer", offerHash)); this.requireCurrent(a);
                // Verify our own certified credential as well before enabling messages.
                step = "verifying local signing credential";
                await this.deps.verify(JSON.stringify(signed), { me: contact.id, peer: a.identity.account.accountId,
                    rootPublicKeyHex: a.identity.account.rootPublicKeyHex.toLowerCase() }); this.requireCurrent(a);
                    this.usedOffers.add(offerHash);
                    if (this.usedOffers.size > 128) this.usedOffers.delete(this.usedOffers.values().next().value!);
                    a.authorized = true; this.preparing = false;
                this.publish("connecting", "Copy this signed answer back to the offer's creator.");
                this.activate(a); this.watchConnect(a);
                return JSON.stringify(signed, null, 2);
            } catch (e) {
                const failure = new Error(`Answer setup failed at ${step}: ${errorDetail(e)}`);
                if (generation === this.generation) this.close(failure.message, "failed");
                throw failure;
            }
        }
        async finishAnswer(json: string): Promise<void> {
            const a = this.active;
            if (!a || a.role !== "offerer" || a.authorized || !a.offerHash || !a.offer || this.preparing) {
                throw new Error("Create an offer here before applying its answer.");
            }
            this.preparing = true;
            let step = "verifying signed answer";
            try {
                if (Date.now() - a.offer.createdAt > 30 * 60 * 1000) throw new Error("Your offer expired.");
                const answer = await this.deps.verify(json, { me: a.identity.account.accountId,
                    peer: a.contact.id, rootPublicKeyHex: a.contact.rootPublicKeyHex! }); this.requireCurrent(a);
                    if (answer.description.type !== "answer" || answer.sessionId !== a.sessionId || answer.replyTo !== a.offerHash) {
                        throw new Error("Answer does not match this installation's current offer.");
                    }
                    a.authorized = true;
                    this.publish("connecting", "Connecting to the authenticated contact…");
                    step = "setting remote answer description";
                    await a.peer.setRemoteDescription(answer.description); this.requireCurrent(a);
                    this.preparing = false; this.activate(a); this.watchConnect(a);
            } catch (e) {
                const failure = new Error(`Applying answer failed at ${step}: ${errorDetail(e)}`);
                if (this.current(a)) this.close(failure.message, "failed");
                throw failure;
            }
        }
        async send(contactId: string, topic: Thread, subtopic: Thread | null, text: string): Promise<void> {
            const a = this.active;
            if (!a || !this.current(a) || !a.authorized || a.contact.id !== contactId ||
                this.state.phase !== "connected" || a.channel?.readyState !== "open") {
                throw new Error("Connect to this contact before sending. No offline queue is implemented.");
                }
                if (this.pending.size >= 128) throw new Error("Too many unconfirmed messages. Reconnect before sending more.");
                const packet: TextPacket = { version: 1, kind: "text", sessionId: a.sessionId,
                    id: await this.deps.randomId(), fromAccountId: a.identity.account.accountId, toAccountId: contactId,
                    sentAt: Date.now(), text: text.trim(), topic, subtopic };
                    this.requireCurrent(a);
                    const raw = JSON.stringify(packet); parsePacket(raw);
                    if (new TextEncoder().encode(raw).length > MAX_WIRE_BYTES) throw new Error("Message packet is too large.");
                    if (a.channel.bufferedAmount > 256 * 1024) throw new Error("Connection is busy; wait before sending.");
                    await this.deps.onOutgoing(packet, a.contact);
            if (!this.current(a) || a.channel.readyState !== "open") {
                await this.deps.onDelivery(packet, a.contact, "unconfirmed"); return;
            }
            const pending: Pending = { timer: null, active: a, packet };
            this.pending.set(packet.id, pending);
            try {
                // Install timeout before send, so a very fast ACK cannot race timer creation.
                pending.timer = setTimeout(() => {
                    if (this.pending.get(packet.id) !== pending) return;
                    pending.timer = null;
                    void this.deps.onDelivery(packet, a.contact, "unconfirmed").catch(() => undefined);
                }, 15000);
                a.channel.send(raw);
            } catch {
                if (pending.timer) clearTimeout(pending.timer);
                pending.timer = null;
                await this.deps.onDelivery(packet, a.contact, "unconfirmed");
            }
        }
        close(detail = "Disconnected. Exchange a fresh offer to reconnect.", phase: LiveState["phase"] = "idle") {
            const old = this.active;
            ++this.generation; this.active = null; this.preparing = false;
            if (this.connectionTimer) { clearTimeout(this.connectionTimer); this.connectionTimer = null; }
            for (const p of this.pending.values()) {
                if (p.timer) clearTimeout(p.timer);
                void this.deps.onDelivery(p.packet, p.active.contact, "unconfirmed").catch(() => undefined);
            }
            this.pending.clear();
            if (old) {
                old.cancelGather?.();
                old.peer.onconnectionstatechange = null; old.peer.ondatachannel = null;
                if (old.channel) {
                    old.channel.onopen = null; old.channel.onclose = null; old.channel.onmessage = null; old.channel.onerror = null;
                    old.channel.close();
                }
                old.peer.close();
            }
            this.publish(phase, detail, old?.contact.id ?? null);
        }
}
