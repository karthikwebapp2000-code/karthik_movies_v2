import { describe, expect, it } from "vitest";
import { buildCorsHeaders, parseAllowedOrigins } from "../../worker/lib/cors";
import { SECURITY_HEADERS } from "../../worker/lib/http";

describe("worker security baseline", () => {
  it("parses comma-separated allowed origins cleanly", () => {
    const origins = parseAllowedOrigins(" https://karthik-movies-v2.pages.dev , http://localhost:5173 ");
    expect(origins).toEqual(["https://karthik-movies-v2.pages.dev", "http://localhost:5173"]);
  });

  it("allows only configured origins in CORS headers", () => {
    const allowed = "https://karthik-movies-v2.pages.dev,http://localhost:5173";
    const valid = buildCorsHeaders("https://karthik-movies-v2.pages.dev", allowed);
    expect(valid["access-control-allow-origin"]).toBe("https://karthik-movies-v2.pages.dev");

    const blocked = buildCorsHeaders("https://unauthorized.example", allowed);
    expect(blocked["access-control-allow-origin"]).toBeUndefined();
  });

  it("includes strict security headers", () => {
    expect(SECURITY_HEADERS["x-content-type-options"]).toBe("nosniff");
    expect(SECURITY_HEADERS["x-frame-options"]).toBe("DENY");
  });
});
