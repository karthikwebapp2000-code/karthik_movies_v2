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

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${encodeURIComponent(
    geminiApiKey
  )}`;

  const prompt = `Analyze this cinema seat layout screenshot for "${parsed.data.screenName}" with extreme precision.
Output ONLY raw Multi-Tier Text Pattern text in this exact structure, with no markdown, code fences, explanations, or extra text:
[Tier Name | upper]
A: __XXXXXX
B: XXXXXX__XXXXXX

[Tier Name | lower]
C: XXXXXXXXX

Strict extraction rules:
- Include each tier using exactly [Tier Name | upper] or [Tier Name | lower], followed by its rows in ROW: PATTERN format.
- Preserve the visible tier/section names and exact row labels, in screenshot order.
- Count every standard square seat box as X (one seat).
- CRITICAL: Count every wider rectangular box, including double-width sofa/couple seats at row ends or back rows, as XX (two seats). Never represent a wide box as one X.
- Use _ for each empty aisle gap and for left-indented empty spaces such as Row A, so columns align vertically across rows.
- Do not invent seats or omit visible seats. Check each row's pattern against the physical seat boxes before responding.`;

  // The client may send either bare base64 or a complete data URL.
  const cleanBase64 = parsed.data.imageBase64
    .trim()
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, "")
    .replace(/\s/g, "");

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: parsed.data.mimeType,
                  data: cleanBase64,
                },
              },
            ],
          },
        ],
        generationConfig: { temperature: 0 },
      }),
    });

    if (!res.ok) {
      return errorResponse("UPSTREAM_ERROR", `Gemini API returned ${res.status}.`, 502, corsHeaders);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("\n").trim();
    if (!rawText) {
      return errorResponse("UPSTREAM_ERROR", "Gemini returned an empty response.", 502, corsHeaders);
    }

    // Remove accidental fenced-code wrappers while preserving the pattern itself.
    const pattern = rawText
      .replace(/^\s*```(?:[a-zA-Z0-9_-]+)?\s*/i, "")
      .replace(/\s*```\s*$/i, "")
      .trim();
    if (!pattern) {
      return errorResponse("UPSTREAM_ERROR", "Gemini returned an empty seating pattern.", 502, corsHeaders);
    }

    return jsonResponse({ ok: true, source: "gemini-2.5-pro", pattern }, 200, corsHeaders);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to parse seat screenshot.";
    return errorResponse("PARSER_EXCEPTION", message, 500, corsHeaders);
  }
}
