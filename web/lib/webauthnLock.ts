/** Optional device biometric unlock via WebAuthn platform authenticator (UI screen lock only, never DB encryption). */

function toBase64Url(buf: ArrayBuffer): string {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
    const pad = "=".repeat((4 - (str.length % 4)) % 4);
    const b64 = (str + pad).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function randomChallenge(size = 32): Uint8Array {
    const arr = new Uint8Array(size);
    crypto.getRandomValues(arr);
    return arr;
}

export async function isBiometricLockAvailable(): Promise<boolean> {
    if (typeof window === "undefined" || !window.isSecureContext) return false;
    if (typeof PublicKeyCredential === "undefined") return false;
    try {
        if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function") {
            return false;
        }
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
        return false;
    }
}

export async function registerLocalBiometric(): Promise<string> {
    if (!(await isBiometricLockAvailable())) {
        throw new Error("Biometrik perangkat membutuhkan HTTPS dan autentikator perangkat (Face ID / Sidik Jari).");
    }
    const cred = (await navigator.credentials.create({
        publicKey: {
            challenge: randomChallenge() as BufferSource,
            rp: { name: "SamSaku" },
            user: {
                id: randomChallenge(16) as BufferSource,
                name: "samsaku-owner",
                displayName: "Pemilik SamSaku",
            },
            pubKeyCredParams: [
                { type: "public-key", alg: -7 },
                { type: "public-key", alg: -257 },
            ],
            authenticatorSelection: {
                authenticatorAttachment: "platform",
                userVerification: "required",
                residentKey: "preferred",
            },
            timeout: 60_000,
            attestation: "none",
        },
    })) as PublicKeyCredential | null;

    if (!cred || !cred.rawId) {
        throw new Error("Pendaftaran biometrik dibatalkan.");
    }
    return toBase64Url(cred.rawId);
}

export async function verifyLocalBiometric(credentialId: string): Promise<boolean> {
    if (!credentialId || !(await isBiometricLockAvailable())) return false;
    try {
        const assertion = await navigator.credentials.get({
            publicKey: {
                challenge: randomChallenge() as BufferSource,
                allowCredentials: [
                    {
                        id: fromBase64Url(credentialId) as BufferSource,
                        type: "public-key",
                        transports: ["internal"],
                    },
                ],
                userVerification: "required",
                timeout: 60_000,
            },
        });
        return Boolean(assertion);
    } catch {
        return false;
    }
}
