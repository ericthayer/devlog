import { supabase } from "../utils/supabase";
import { Asset, CaseStudy } from "../types";

/**
 * Thin client for the `gemini` Supabase Edge Function.
 * The Gemini API key, model choice, prompts, and retry logic all live server-side
 * (supabase/functions/gemini). Nothing here ever sees the key.
 */

type GeminiAction =
  | { action: "analyzeAsset"; data: string; mimeType: string; useThinking: boolean }
  | {
      action: "generateCaseStudy";
      assets: Pick<Asset, "aiName" | "topic" | "context">[];
      contextPrompt: string;
      useThinking: boolean;
    };

const invokeGemini = async <T>(body: GeminiAction, fallbackMessage: string): Promise<T> => {
  const { data, error } = await supabase.functions.invoke<T>("gemini", { body });
  if (error) {
    // FunctionsHttpError carries the JSON body from the function in `context`.
    let message = fallbackMessage;
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const payload = (await context.json().catch(() => null)) as { error?: string } | null;
      if (payload?.error) message = payload.error;
    }
    throw new Error(message);
  }
  if (!data) throw new Error(fallbackMessage);
  return data;
};

const readAsBase64 = (file: File): Promise<string> =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Failed to read file for analysis"));
    reader.readAsDataURL(file);
  });

export const analyzeAsset = async (
  file: File,
  mimeType: string,
  useThinking: boolean = false,
): Promise<Partial<Asset>> => {
  const data = await readAsBase64(file);
  return invokeGemini<Partial<Asset>>(
    { action: "analyzeAsset", data, mimeType, useThinking },
    "Failed to analyze file metadata",
  );
};

export const generateCaseStudy = async (
  assets: Asset[],
  contextPrompt: string,
  useThinking: boolean = true,
): Promise<Partial<CaseStudy>> =>
  invokeGemini<Partial<CaseStudy>>(
    {
      action: "generateCaseStudy",
      assets: assets.map(({ aiName, topic, context }) => ({ aiName, topic, context })),
      contextPrompt,
      useThinking,
    },
    "Failed to synthesize case study content",
  );
