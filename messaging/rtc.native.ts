import { RTCPeerConnection } from "react-native-webrtc";
import type { Peer } from "./rtc.contract";
export function createPeer(): Peer {
    return new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    }) as unknown as Peer;
}
