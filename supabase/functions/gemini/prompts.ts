import { Type } from "npm:@google/genai@1.37.0";

/** Model + prompt config lives server-side so the browser can't pick models or budgets. */
export const MODELS = {
  fast: "gemini-2.0-flash",
  thinking: "gemini-2.5-flash",
} as const;

export const ANALYZE_PROMPT =
  `Analyze this file and extract its properties for a professional naming convention: [topic]-[type]-[context]-[variant]-[version].
Return standard text strings for each field. DO NOT use artificial spacing between characters.
Return as JSON with keys: topic, type, context, variant, version.`;

export const ANALYZE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    topic: { type: Type.STRING },
    type: { type: Type.STRING },
    context: { type: Type.STRING },
    variant: { type: Type.STRING },
    version: { type: Type.STRING },
  },
  required: ["topic", "type", "context", "variant", "version"],
};

export interface AssetSummary {
  aiName: string;
  topic: string;
  context: string;
}

export const caseStudyPrompt = (assets: AssetSummary[], contextPrompt: string): string => {
  const assetInfo = assets.map((a) => `- ${a.aiName} (${a.topic}, ${a.context})`).join("\n");
  return `Based on these design artifacts:
${assetInfo}

And this user context: "${contextPrompt}"

Create a professional UX/FE mini-case study.
IMPORTANT: Return standard, human-readable text. DO NOT add spaces between every letter (e.g., return "User Account" not "U S E R  A C C O U N T").

Format:
- title: Clear, descriptive title.
- problem: Concise challenge statement.
- approach: Technical methodology.
- outcome: Results achieved.
- nextSteps: Future roadmap.
- seoMetadata: { title, description, keywords[] }
- tags: 3 string tags.

Return as a structured JSON object.`;
};

export const caseStudyFallbackPrompt = (assets: AssetSummary[]): string =>
  `Based on these design artifacts:\n${assets.map((a) => a.aiName).join(", ")}\n\nCreate a case study JSON with title, problem, approach, outcome, nextSteps, tags, and seoMetadata (title, description, keywords).`;

export const CASE_STUDY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    problem: { type: Type.STRING },
    approach: { type: Type.STRING },
    outcome: { type: Type.STRING },
    nextSteps: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    seoMetadata: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  },
  required: ["title", "problem", "approach", "outcome", "nextSteps", "tags", "seoMetadata"],
};
