import type { Peer } from "./rtc.contract";
export function createPeer(): Peer {
    if (typeof window === "undefined" || !window.isSecureContext || !window.RTCPeerConnection) {
        throw new Error("Use a recent browser on HTTPS or localhost for WebRTC.");
    }
    // Narrow boundary: both platform implementations satisfy the common methods used here.
    return new window.RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    }) as unknown as Peer;
}
