// Supabase Edge Function: server-side proxy for every Gemini call.
// The Gemini key lives only in the GEMINI_API_KEY function secret and never reaches the browser.
import { GoogleGenAI } from "npm:@google/genai@1.37.0";
import { createClient } from "npm:@supabase/supabase-js@2.91.0";
import { corsHeaders } from "../_shared/cors.ts";
import {
  ANALYZE_PROMPT,
  ANALYZE_SCHEMA,
  type AssetSummary,
  CASE_STUDY_SCHEMA,
  caseStudyFallbackPrompt,
  caseStudyPrompt,
  MODELS,
} from "./prompts.ts";

type GeminiRequest =
  | { action: "analyzeAsset"; data: string; mimeType: string; useThinking?: boolean }
  | { action: "generateCaseStudy"; assets: AssetSummary[]; contextPrompt: string; useThinking?: boolean };

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ~10 MB file once base64-encoded (4/3 overhead).
const MAX_BASE64_LENGTH = 14_000_000;
const MAX_ASSETS = 20;
const MAX_CONTEXT_LENGTH = 4_000;

const json = (body: unknown, status: number, origin: string | null): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });

/** Roles allowed to spend Gemini quota. super_admin is the owner role added with the RLS rework. */
const AI_ROLES: ReadonlySet<string> = new Set(["publisher", "super_admin"]);

/** Only signed-in publishers (or super_admins) may spend Gemini quota. */
const requirePublisher = async (req: Request): Promise<void> => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) throw new HttpError(401, "Not signed in");

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) throw new HttpError(401, "Not signed in");

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: roleRow } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!AI_ROLES.has(roleRow?.role ?? "")) throw new HttpError(403, "Publisher role required");
};

const parseRequest = (body: unknown): GeminiRequest => {
  if (!body || typeof body !== "object") throw new HttpError(400, "Invalid body");
  const b = body as Record<string, unknown>;

  if (b.action === "analyzeAsset") {
    if (typeof b.data !== "string" || typeof b.mimeType !== "string") {
      throw new HttpError(400, "data and mimeType are required");
    }
    if (b.data.length > MAX_BASE64_LENGTH) throw new HttpError(413, "File too large for analysis");
    return { action: "analyzeAsset", data: b.data, mimeType: b.mimeType, useThinking: b.useThinking === true };
  }

  if (b.action === "generateCaseStudy") {
    if (!Array.isArray(b.assets) || typeof b.contextPrompt !== "string") {
      throw new HttpError(400, "assets and contextPrompt are required");
    }
    const assets: AssetSummary[] = b.assets.slice(0, MAX_ASSETS).map((a) => {
      const r = (a ?? {}) as Record<string, unknown>;
      return { aiName: String(r.aiName ?? ""), topic: String(r.topic ?? ""), context: String(r.context ?? "") };
    });
    return {
      action: "generateCaseStudy",
      assets,
      contextPrompt: b.contextPrompt.slice(0, MAX_CONTEXT_LENGTH),
      useThinking: b.useThinking === true,
    };
  }

  throw new HttpError(400, "Unknown action");
};

const analyzeAsset = async (ai: GoogleGenAI, req: Extract<GeminiRequest, { action: "analyzeAsset" }>, thinking: boolean): Promise<unknown> => {
  const response = await ai.models.generateContent({
    model: thinking ? MODELS.thinking : MODELS.fast,
    contents: { parts: [{ inlineData: { data: req.data, mimeType: req.mimeType } }, { text: ANALYZE_PROMPT }] },
    config: {
      // Flash thinking budget max is 24576; maxOutputTokens must be set alongside it.
      ...(thinking ? { thinkingConfig: { thinkingBudget: 16384 }, maxOutputTokens: 20480 } : {}),
      responseMimeType: "application/json",
      responseSchema: ANALYZE_SCHEMA,
    },
  });
  if (!response.text) throw new Error("No analysis data returned from model");
  return JSON.parse(response.text);
};

const generateCaseStudy = async (ai: GoogleGenAI, req: Extract<GeminiRequest, { action: "generateCaseStudy" }>): Promise<unknown> => {
  try {
    const response = await ai.models.generateContent({
      model: MODELS.thinking,
      contents: { parts: [{ text: caseStudyPrompt(req.assets, req.contextPrompt) }] },
      config: {
        ...(req.useThinking ? { thinkingConfig: { thinkingBudget: 24576 }, maxOutputTokens: 32768 } : {}),
        responseMimeType: "application/json",
        responseSchema: CASE_STUDY_SCHEMA,
      },
    });
    if (!response.text) throw new Error("No case study content generated");
    return JSON.parse(response.text);
  } catch (e) {
    if (!req.useThinking) throw e;
    console.warn("Thinking synthesis failed, retrying with fast model", e);
    const fallback = await ai.models.generateContent({
      model: MODELS.fast,
      contents: caseStudyFallbackPrompt(req.assets),
      config: { responseMimeType: "application/json" },
    });
    if (!fallback.text) throw e;
    return JSON.parse(fallback.text);
  }
};

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);

  try {
    await requirePublisher(req);
    const body = parseRequest(await req.json().catch(() => null));

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) throw new HttpError(500, "Gemini is not configured");
    const ai = new GoogleGenAI({ apiKey });

    if (body.action === "analyzeAsset") {
      try {
        return json(await analyzeAsset(ai, body, body.useThinking === true), 200, origin);
      } catch (e) {
        if (!body.useThinking) throw e;
        console.warn("Thinking analysis failed, retrying without thinking", e);
        return json(await analyzeAsset(ai, body, false), 200, origin);
      }
    }
    return json(await generateCaseStudy(ai, body), 200, origin);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, origin);
    console.error("Gemini proxy failed", e);
    // Don't leak upstream error details (they can include request metadata).
    return json({ error: "AI request failed" }, 502, origin);
  }
});
