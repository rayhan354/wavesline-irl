import * as Crypto from "expo-crypto";
import { keyStore } from "../identity/keyStore";
import { loadAccountIdentity } from "../identity/accountService";
import { loadStoredDeviceLinkPackage } from "../identity/accountStorage";
import { bytesToHex, signEnvelope, verifySignalJson, signalHash } from "./authCore";
import type { Credential, UnsignedSignal, Signal } from "./protocol";

export const hash = async (text: string): Promise<string> =>
(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text)).toLowerCase();
export const randomId = async (): Promise<string> => bytesToHex(await Crypto.getRandomBytesAsync(16));
export async function signingIdentity() {
    const account = await loadAccountIdentity();
    if (!account) throw new Error("Create or link an account first.");
    const root = await keyStore.getPublicKey("account-root");
    let credential: Credential;
    let keyId: "account-root" | "device-signing";
    if (root && root.publicKeyHex.toLowerCase() === account.rootPublicKeyHex.toLowerCase()) {
        credential = { kind: "root", publicKeyHex: root.publicKeyHex.toLowerCase() };
        keyId = "account-root";
    } else {
        const linked = await loadStoredDeviceLinkPackage();
        const device = await keyStore.getPublicKey("device-signing");
        if (!linked || !device || linked.account.accountId !== account.accountId ||
            linked.certificate.devicePublicKeyHex !== device.publicKeyHex.toLowerCase()) {
            throw new Error("This installation lacks a valid account signing credential.");
            }
            credential = { kind: "device", publicKeyHex: device.publicKeyHex.toLowerCase(), certificate: linked.certificate };
        keyId = "device-signing";
    }
    return {
        account, credential,
        sign: (s: UnsignedSignal) => signEnvelope(s, (bytes) => keyStore.sign(keyId, bytes)),
    };
}
export const verify = (json: string, expected: { me: string; peer: string; rootPublicKeyHex: string }) =>
verifySignalJson(json, expected, hash);
export const fingerprint = (signal: Signal) => signalHash(signal, hash);
