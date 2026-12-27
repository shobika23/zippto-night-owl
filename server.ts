import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

interface InsightsRequestBody {
  mode?: "executive" | "question";
  questionNumber?: number;
  summary?: Record<string, unknown>;
  focusPrompt?: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(getGeminiClient()) });
  });

  app.post("/api/insights", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Gemini API key is not configured. Check GEMINI_API_KEY in Settings > Secrets to enable AI-generated narrative briefings.",
      });
      return;
    }

    const body = (req.body || {}) as InsightsRequestBody;
    if (!body.summary || typeof body.summary !== "object") {
      res.status(400).json({ error: "Missing analytics summary payload." });
      return;
    }

    const summaryJson = JSON.stringify(body.summary, null, 2);

    const prompt =
      body.mode === "question" && body.questionNumber
        ? `You are a senior quick-commerce analytics strategist analyzing the Zippto Night Owl dataset (launched 28 September 2026; Night = 00:00–04:00 IST).
Strictly use ONLY the verified aggregated metrics below. Do not invent or assume any missing figures.

Focus: Business Question ${body.questionNumber}
Additional context: ${body.focusPrompt || "Provide concise operational root-cause and recommendation."}

Verified metrics JSON:
${summaryJson}

Return a crisp 3-part response (under 140 words):
1. Finding (citing exact numbers from the JSON)
2. Why it matters for unit economics or SLA
3. One concrete action to test next.`
        : `You are a senior quick-commerce VP of Analytics preparing an executive briefing for Zippto Night Owl (00:00–04:00 IST night delivery launched 28 September 2026).
Strictly use ONLY the verified aggregated metrics below calculated from the user's uploaded dataset. Never fabricate numbers, cities, or trends not present in the JSON.

Verified dataset summary JSON:
${summaryJson}

Write a structured executive brief covering:
1. Headline Verdict (should Zippto scale, optimize, or pause Night Owl?)
2. Unit Economics & Fixed Cost Reality (night vs day contribution margin, zero-order store-night drag, worst city)
3. Customer, SLA & Experiment Takeaway (repeat rate, on-time %, refund rate, free-delivery lift vs margin trade-off)
4. Top 3 Prioritized Recommendations with expected operational lever.

Keep prose direct, quantitative, and concise (under 280 words). Use plain markdown headings and short bullet points.`;

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        system_instruction:
          "You are an objective, quantitative quick-commerce analytics advisor. Cite exact figures from the supplied JSON with Indian Rupee (₹) formatting where applicable. Never fabricate missing metrics.",
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({
          error: "Gemini returned an empty analysis response. Please retry.",
        });
        return;
      }

      res.json({
        analysis: text,
        model: "gemini-helium",
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to generate AI analysis.";
      const status =
        /PERMISSION_DENIED|API_KEY_INVALID|403|401/i.test(message)
          ? 403
          : /RESOURCE_EXHAUSTED|429/i.test(message)
            ? 429
            : 502;
      res.status(status).json({
        error: message,
      });
    }
  });

  if (!isProduction) {
    const publicDatasetsPath = path.resolve(__dirname, "public", "datasets");
    if (fs.existsSync(publicDatasetsPath)) {
      app.use("/datasets", express.static(publicDatasetsPath));
    }
    app.use("/datasets", (_req, res) => {
      res.status(404).json({ error: "Dataset file not found." });
    });

    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.use("/datasets", (_req, res) => {
        res.status(404).json({ error: "Dataset file not found." });
      });
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Zippto Night Owl server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
