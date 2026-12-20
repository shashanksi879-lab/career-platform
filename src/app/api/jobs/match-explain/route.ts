import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const GEMINI_FLASH_MODEL = "gemini-3.8-flash";
const DAILY_LIMIT = 20;
const MAX_RESUME_CHARS = 12000;
const MAX_JD_CHARS = 6000;
const MAX_FIELD_CHARS = 200;

export interface JobMatchExplanation {
  matchedSkills: string[];
  missingSkills: string[];
  explanation: string;
  titleOnly?: boolean;
}

const dailyUsage = new Map<string, { date: string; count: number }>();
const explanationCache = new Map<string, JobMatchExplanation>();

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getRemainingCount(userId: string): number {
  const today = getTodayKey();
  const entry = dailyUsage.get(userId);
  if (!entry || entry.date !== today) return DAILY_LIMIT;
  return Math.max(0, DAILY_LIMIT - entry.count);
}

function incrementUsage(userId: string): void {
  const today = getTodayKey();
  const entry = dailyUsage.get(userId);
  if (!entry || entry.date !== today) {
    dailyUsage.set(userId, { date: today, count: 1 });
  } else {
    entry.count += 1;
  }
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const resumeId = typeof body.resumeId === "string" ? body.resumeId.trim() : "";
    const jobTitle =
      typeof body.jobTitle === "string" ? body.jobTitle.trim().slice(0, MAX_FIELD_CHARS) : "";
    const company =
      typeof body.company === "string" ? body.company.trim().slice(0, MAX_FIELD_CHARS) : "";
    const rawJobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
    const jobId = rawJobId || `${company}:${jobTitle}`;
    const jobDescription =
      typeof body.jobDescription === "string"
        ? body.jobDescription.trim().slice(0, MAX_JD_CHARS)
        : "";

    if (!resumeId) {
      console.error("[match-explain] Missing resumeId");
      return NextResponse.json(
        { error: "Please select an active resume." },
        { status: 400 }
      );
    }
    if (!jobTitle) {
      console.error("[match-explain] Missing jobTitle");
      return NextResponse.json(
        { error: "Job title is missing." },
        { status: 400 }
      );
    }

    const cacheKey = `${user.id}:${resumeId}:${jobId}`;
    const cached = explanationCache.get(cacheKey);
    if (cached) {
      return NextResponse.json({
        ...cached,
        cached: true,
        remaining: getRemainingCount(user.id),
      });
    }

    if (getRemainingCount(user.id) <= 0) {
      return NextResponse.json(
        {
          error:
            "You've reached the daily limit of 20 AI match explanations. Please try again tomorrow.",
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI match explanation is not configured on the server." },
        { status: 500 }
      );
    }

    const { data: resumeRow, error: resumeError } = await supabase
      .from("resumes")
      .select("content")
      .eq("id", resumeId)
      .eq("user_id", user.id)
      .single();

    if (resumeError || !resumeRow?.content) {
      return NextResponse.json(
        { error: "Could not find the selected resume." },
        { status: 404 }
      );
    }

    const resumeText = resumeRow.content.trim().slice(0, MAX_RESUME_CHARS);
    if (resumeText.length < 20) {
      return NextResponse.json(
        { error: "The selected resume has too little text to evaluate." },
        { status: 400 }
      );
    }

    const prompt = [
      "You are a technical recruiter explaining how a candidate's resume matches a single job.",
      "STRICT RULE: Only use facts explicitly present in the resume text. NEVER invent skills or experience.",
      "Keep the explanation to exactly 2 concise sentences.",
      "",
      `Job Title: ${jobTitle}`,
      company ? `Company: ${company}` : "",
      jobDescription
        ? `Job Description:\n${jobDescription}`
        : "Job Description: Not provided (evaluate based on job title only).",
      "",
      `Resume Text:\n${resumeText}`,
      "",
      "Return ONLY valid JSON with this exact schema:",
      "{",
      '  "matchedSkills": string[],',
      '  "missingSkills": string[],',
      '  "explanation": string',
      "}",
    ]
      .filter(Boolean)
      .join("\n");

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_FLASH_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return NextResponse.json(
        { error: "AI match service failed. Please try again." },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== "string") {
      return NextResponse.json(
        { error: "AI returned an empty response. Please try again." },
        { status: 502 }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "AI returned invalid JSON. Please try again." },
        { status: 502 }
      );
    }

    const result: JobMatchExplanation = {
      matchedSkills: toStringArray(parsed.matchedSkills),
      missingSkills: toStringArray(parsed.missingSkills),
      explanation:
        typeof parsed.explanation === "string" ? parsed.explanation.trim() : "",
      titleOnly: !jobDescription,
    };

    explanationCache.set(cacheKey, result);
    incrementUsage(user.id);

    return NextResponse.json({
      ...result,
      cached: false,
      remaining: getRemainingCount(user.id),
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error explaining job match." },
      { status: 500 }
    );
  }
}
