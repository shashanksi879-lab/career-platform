import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const GEMINI_FLASH_MODEL = "gemini-3.8-flash";
const DAILY_LIMIT = 10;
const MAX_RESUME_CHARS = 15000;
const MAX_JD_CHARS = 8000;
const MAX_FIELD_CHARS = 200;

const dailyUsage = new Map<string, { date: string; count: number }>();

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

export interface ResumeAnalysisResult {
  overallScore: number;
  atsScore: number;
  strengths: string[];
  weaknesses: string[];
  missingSkills: string[];
  suggestedChanges: string[];
}

function clampScore(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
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

    if (getRemainingCount(user.id) <= 0) {
      return NextResponse.json(
        {
          error:
            "You've reached the daily limit of 10 resume analyses. Please try again tomorrow.",
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI analysis is not configured on the server." },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const resumeId = typeof body.resumeId === "string" ? body.resumeId.trim() : "";
    const company =
      typeof body.company === "string" ? body.company.trim().slice(0, MAX_FIELD_CHARS) : "";
    const role =
      typeof body.role === "string" ? body.role.trim().slice(0, MAX_FIELD_CHARS) : "";
    const jobDescription =
      typeof body.jobDescription === "string"
        ? body.jobDescription.trim().slice(0, MAX_JD_CHARS)
        : "";

    if (!resumeId) {
      return NextResponse.json({ error: "Please select a saved resume." }, { status: 400 });
    }
    if (!company || !role) {
      return NextResponse.json(
        { error: "Please enter both target company and target role." },
        { status: 400 }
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
        { error: "The selected resume has too little text to analyze." },
        { status: 400 }
      );
    }

    const today = getTodayKey();
    const prompt = [
      "You are an expert technical recruiter and ATS resume reviewer.",
      `Today's date is ${today}. Do NOT flag any dates on or before ${today} as future dates.`,
      "STRICT RULE: Never invent skills, experience, or qualifications. Only use facts explicitly present in the resume text.",
      "Analyze the resume below for the target company and role.",
      jobDescription
        ? "Compare the resume against the provided job description. For missingSkills, list ONLY skills that the job description requires or strongly prefers that are NOT present in the resume."
        : "No job description was provided. For missingSkills, list only key skills commonly required for the target role that are NOT present in the resume.",
      "",
      `Target Company: ${company}`,
      `Target Role: ${role}`,
      jobDescription ? `\nJob Description:\n${jobDescription}` : "",
      `\nResume Text:\n${resumeText}`,
      "",
      "Return ONLY valid JSON with this exact schema:",
      "{",
      '  "overallScore": number (0-100),',
      '  "atsScore": number (0-100),',
      '  "strengths": string[],',
      '  "weaknesses": string[],',
      '  "missingSkills": string[],',
      '  "suggestedChanges": string[]',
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

    if (geminiRes.status === 429) {
      return NextResponse.json(
        {
          error:
            "The AI service is temporarily busy (rate limit reached). Please wait a moment and try again.",
        },
        { status: 429 }
      );
    }

    if (!geminiRes.ok) {
      return NextResponse.json(
        {
          error:
            "The AI service could not complete the analysis right now. Please try again shortly.",
        },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== "string" || !rawText.trim()) {
      return NextResponse.json(
        { error: "Received an empty response from the AI service. Please try again." },
        { status: 502 }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Could not parse the AI analysis response. Please try again." },
        { status: 502 }
      );
    }

    const analysis: ResumeAnalysisResult = {
      overallScore: clampScore(parsed.overallScore),
      atsScore: clampScore(parsed.atsScore),
      strengths: toStringArray(parsed.strengths),
      weaknesses: toStringArray(parsed.weaknesses),
      missingSkills: toStringArray(parsed.missingSkills),
      suggestedChanges: toStringArray(parsed.suggestedChanges),
    };

    incrementUsage(user.id);

    return NextResponse.json({
      analysis,
      remainingToday: getRemainingCount(user.id),
    });
  } catch (err) {
    console.error("[/api/resumes/analyze] Error:", err);
    return NextResponse.json(
      { error: "Something went wrong while analyzing your resume. Please try again." },
      { status: 500 }
    );
  }
}
