export type Description = { type: "offer" | "answer"; sdp: string };
export interface Channel {
    readonly label: string;
    readonly ordered: boolean;
    readonly maxRetransmits?: number | null;
    readonly maxPacketLifeTime?: number | null;
    readonly readyState: string;
    readonly bufferedAmount: number;
    onopen: (() => void) | null;
    onclose: (() => void) | null;
    onerror: (() => void) | null;
    onmessage: ((event: { data: unknown }) => void) | null;
    send(text: string): void;
    close(): void;
}
export interface Peer {
    readonly localDescription: Description | null;
    readonly iceGatheringState: string;
    readonly connectionState: string;
    onicegatheringstatechange: (() => void) | null;
    onconnectionstatechange: (() => void) | null;
    ondatachannel: ((event: { channel: Channel }) => void) | null;
    createDataChannel(label: string, options: { ordered: boolean }): Channel;
    createOffer(): Promise<Description>;
    createAnswer(): Promise<Description>;
    setLocalDescription(description: Description): Promise<void>;
    setRemoteDescription(description: Description): Promise<void>;
    close(): void;
}
