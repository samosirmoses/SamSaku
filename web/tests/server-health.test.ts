import assert from "node:assert/strict";
import { describe, it } from "node:test";

import pkg from "../package.json";
import {
    WEB_VERSION,
    buildHealthUrl,
    fetchServerVersion,
    formatVersionLine,
    parseHealthVersion,
} from "../lib/serverHealth";

describe("serverHealth URL derivation, payload parsing & version caption", () => {
    it("derives /health URL from production and local /v1 endpoints", () => {
        assert.equal(buildHealthUrl("/v1"), "/health");
        assert.equal(buildHealthUrl("http://localhost:8000/v1"), "http://localhost:8000/health");
        assert.equal(buildHealthUrl("/v1/"), "/health");
        assert.equal(buildHealthUrl("http://localhost:8000/v1/"), "http://localhost:8000/health");
        assert.equal(buildHealthUrl("https://samsaku.example/api/v1"), "https://samsaku.example/api/health");
        assert.equal(buildHealthUrl("http://localhost:8000"), "http://localhost:8000/health");
    });

    it("reads WEB_VERSION directly from web/package.json", () => {
        assert.equal(WEB_VERSION, pkg.version);
        assert.ok(WEB_VERSION.length > 0);
    });

    it("parses valid version strings and rejects missing or malformed values", () => {
        assert.equal(parseHealthVersion({ status: "ok", version: "3.9.0" }), "3.9.0");
        assert.equal(parseHealthVersion({ status: "ok", version: " 4.0.1 " }), "4.0.1");
        assert.equal(parseHealthVersion({ status: "ok", version: "" }), null);
        assert.equal(parseHealthVersion({ status: "ok", version: "   " }), null);
        assert.equal(parseHealthVersion({ status: "ok", version: 4 }), null);
        assert.equal(parseHealthVersion({ status: "ok" }), null);
        assert.equal(parseHealthVersion(null), null);
        assert.equal(parseHealthVersion("ok"), null);
    });

    it("fetches server version without auth headers and handles failures gracefully", async () => {
        let calledUrl = "";
        let calledInit: RequestInit | undefined;
        const okFetch: typeof fetch = (async (input, init) => {
            calledUrl = String(input);
            calledInit = init;
            return {
                ok: true,
                json: async () => ({ status: "ok", version: "4.0.0" }),
            } as Response;
        }) as typeof fetch;

        const ver = await fetchServerVersion("/v1", okFetch);
        assert.equal(ver, "4.0.0");
        assert.equal(calledUrl, "/health");
        assert.equal(calledInit?.method, "GET");
        assert.equal(calledInit?.credentials, "omit");
        assert.equal(calledInit?.headers, undefined);

        const httpErrFetch: typeof fetch = (async () => ({ ok: false, status: 503 }) as Response) as typeof fetch;
        assert.equal(await fetchServerVersion("http://localhost:8000/v1", httpErrFetch), null);

        const badJsonFetch: typeof fetch = (async () =>
            ({
                ok: true,
                json: async () => {
                    throw new SyntaxError("Unexpected token");
                },
            }) as unknown as Response) as typeof fetch;
        assert.equal(await fetchServerVersion("/v1", badJsonFetch), null);

        const networkErrFetch: typeof fetch = (async () => {
            throw new TypeError("Failed to fetch");
        }) as typeof fetch;
        assert.equal(await fetchServerVersion("/v1", networkErrFetch), null);
    });

    it("formats all version line states according to spec", () => {
        assert.equal(formatVersionLine("4.0.0", { status: "ok", version: "3.9.0" }), "SamSaku Web v4.0.0 · Server v3.9.0");
        assert.equal(formatVersionLine("4.0.0", { status: "demo" }), "SamSaku Web v4.0.0 · Server: mode contoh");
        assert.equal(formatVersionLine("4.0.0", { status: "loading" }), "SamSaku Web v4.0.0 · Server: …");
        assert.equal(formatVersionLine("4.0.0", { status: "offline" }), "SamSaku Web v4.0.0 · Server: tidak terhubung");
    });
});
