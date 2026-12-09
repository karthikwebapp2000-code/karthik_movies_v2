import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";

const parseImageSchema = z.object({
  imageBase64: z.string().min(10),
  mimeType: z.string().trim().min(3).default("image/png"),
  screenName: z.string().trim().min(1).max(60).default("Screen 1"),
});

const FALLBACK_PATTERN = `[Balcony | upper]
P: XXXXX__XXXXX
O: XXXXX__XXXXX

[First Class | lower]
N: XXXXXX__XXXXXX
M: XXXXXX__XXXXXX
L: XXXXXX__XXXXXX`;

export async function handleParseSeatScreenshot(
  geminiApiKey: string | undefined,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = parseImageSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "imageBase64 is required.", 400, corsHeaders);
  }

  if (!geminiApiKey) {
    return jsonResponse(
      {
        ok: true,
        source: "fallback",
        pattern: FALLBACK_PATTERN,
        message: "GEMINI_API_KEY not configured; loaded sample multi-tier pattern.",
      },
      200,
      corsHeaders
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    geminiApiKey
  )}`;

  const prompt = `Analyze this cinema seat layout screenshot for "${parsed.data.screenName}".
Return ONLY plain text in this exact format (no markdown fences):
[Tier Name | upper or lower]
ROWLABEL: XXXXX__XXXXX

Rules:
- Use X for each seat and _ for each aisle gap.
- Preserve exact row labels from back/top to front/bottom.`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: parsed.data.mimeType, data: parsed.data.imageBase64 } },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    return errorResponse("UPSTREAM_ERROR", `Gemini API returned ${res.status}.`, 502, corsHeaders);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    return errorResponse("UPSTREAM_ERROR", "Gemini returned an empty response.", 502, corsHeaders);
  }

  return jsonResponse({ ok: true, source: "gemini-2.5-flash", pattern: text }, 200, corsHeaders);
}
