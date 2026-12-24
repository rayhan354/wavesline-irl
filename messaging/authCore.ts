import { ed25519 } from "@noble/curves/ed25519.js";
import { certificateBytes, parseSignal, signalText, signedSignalText } from "./protocol";
import type { Signal, UnsignedSignal } from "./protocol";

export function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
export function hexToBytes(text: string): Uint8Array {
    if (!/^(?:[0-9a-f]{2})+$/.test(text)) throw new Error("Invalid hex.");
    return Uint8Array.from(text.match(/../g)!, (part) => parseInt(part, 16));
}
export type Hash = (text: string) => Promise<string>;
export async function verifySignalJson(json: string, expected: {
    me: string; peer: string; rootPublicKeyHex: string;
}, hash: Hash, now = Date.now()): Promise<Signal> {
    const s = parseSignal(json);
    if (s.fromAccountId !== expected.peer || s.toAccountId !== expected.me || expected.me === expected.peer ||
        s.rootPublicKeyHex !== expected.rootPublicKeyHex.toLowerCase() ||
        `wl1_${await hash(`wavesline-account-v1:${s.rootPublicKeyHex}`)}` !== s.fromAccountId) {
        throw new Error("Connection package does not match this contact and account.");
        }
        const age = now - s.createdAt;
    if (age > 30 * 60 * 1000 || age < -60 * 1000) throw new Error("Connection package expired. Create a new offer.");
    if (s.credential.kind === "root") {
        if (s.credential.publicKeyHex !== s.rootPublicKeyHex) throw new Error("Wrong root signing key.");
    } else {
        const c = s.credential.certificate;
        if (c.accountId !== s.fromAccountId || c.devicePublicKeyHex !== s.credential.publicKeyHex ||
            c.issuedAt > s.createdAt + 60 * 1000 ||
            !ed25519.verify(hexToBytes(c.signatureHex), certificateBytes(c), hexToBytes(s.rootPublicKeyHex))) {
            throw new Error("Device authorization failed.");
            }
    }
    if (!ed25519.verify(hexToBytes(s.signatureHex), new TextEncoder().encode(signalText(s)),
        hexToBytes(s.credential.publicKeyHex))) throw new Error("Connection signature failed.");
    return s;
}
export async function signEnvelope(s: UnsignedSignal, sign: (bytes: Uint8Array) => Promise<Uint8Array>): Promise<Signal> {
    return { ...s, signatureHex: bytesToHex(await sign(new TextEncoder().encode(signalText(s)))) };
}
export function signalHash(s: Signal, hash: Hash): Promise<string> {
    return hash(signedSignalText(s));
}
