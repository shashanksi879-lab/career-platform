import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  DAILY_AI_LIMIT,
  GEMINI_FLASH_MODEL,
  getRemainingAiCount,
  getTodayKey,
  incrementAiUsage,
} from "@/lib/resumes/ai-limit";

export const runtime = "nodejs";

const MAX_RESUME_CHARS = 15000;
const MAX_JD_CHARS = 8000;
const MAX_FIELD_CHARS = 200;

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function parseJsonTolerant(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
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

    if (getRemainingAiCount(user.id) <= 0) {
      return NextResponse.json(
        {
          error: `You've reached the daily limit of ${DAILY_AI_LIMIT} AI requests. Please try again tomorrow.`,
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI assistant is not configured on the server." },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const mode = body.mode === "interview_prep" ? "interview_prep" : "skill_gap";
    const today = getTodayKey();
    let prompt = "";

    if (mode === "skill_gap") {
      const resumeId = typeof body.resumeId === "string" ? body.resumeId.trim() : "";
      const role =
        typeof body.role === "string" ? body.role.trim().slice(0, MAX_FIELD_CHARS) : "";
      const jobDescription =
        typeof body.jobDescription === "string"
          ? body.jobDescription.trim().slice(0, MAX_JD_CHARS)
          : "";

      if (!resumeId) {
        return NextResponse.json({ error: "Please select a saved resume." }, { status: 400 });
      }
      if (!role) {
        return NextResponse.json({ error: "Please enter a target role." }, { status: 400 });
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

      prompt = [
        "You are a technical career coach.",
        `Today's date is ${today}.`,
        "STRICT RULE: For existingSkills, ONLY list skills explicitly present in the resume text. NEVER invent skills.",
        "Analyze the skill gap between the resume and the target role (and optional job description).",
        "For skillsToLearn, list missing or weak skills ordered from highest to lowest priority.",
        "For learningPath, provide 3 to 5 concrete steps, each mentioning free resource types (e.g. official docs, free interactive tutorials, open-source projects).",
        "",
        `Target Role: ${role}`,
        jobDescription ? `\nJob Description:\n${jobDescription}` : "",
        `\nResume Text:\n${resumeText}`,
        "",
        "Return ONLY valid JSON with this exact schema:",
        "{",
        '  "existingSkills": string[],',
        '  "skillsToLearn": string[],',
        '  "learningPath": string[]',
        "}",
      ]
        .filter(Boolean)
        .join("\n");
    } else {
      const company =
        typeof body.company === "string" ? body.company.trim().slice(0, MAX_FIELD_CHARS) : "";
      const role =
        typeof body.role === "string" ? body.role.trim().slice(0, MAX_FIELD_CHARS) : "";
      const experienceLevel =
        typeof body.experienceLevel === "string" &&
        ["Intern/Fresher", "1-3 years", "3+ years"].includes(body.experienceLevel)
          ? body.experienceLevel
          : "Intern/Fresher";

      if (!company || !role) {
        return NextResponse.json(
          { error: "Please enter both company and target role." },
          { status: 400 }
        );
      }

      prompt = [
        "You are a technical interview coach.",
        `Today's date is ${today}.`,
        "Provide general interview preparation guidance (not insider information) for the company, role, and experience level below.",
        `Target Experience Level: ${experienceLevel}.`,
        "- Tailor most of the 8 sample questions to match this experience level, with at most 2 harder questions clearly labeled \"[Stretch]\" at the start.",
        "- NEVER state specific facts about a company's interview process (formats, tools, rounds) as certain. Anything company-specific MUST be worded as \"commonly reported\" or left out.",
        "Return: likely question categories, 8 sample questions (mix of technical and behavioral), what to study, and practical tips.",
        "",
        `Company: ${company}`,
        `Target Role: ${role}`,
        `Experience Level: ${experienceLevel}`,
        "",
        "Return ONLY valid JSON with this exact schema:",
        "{",
        '  "categories": string[],',
        '  "questions": string[],',
        '  "whatToStudy": string[],',
        '  "tips": string[]',
        "}",
      ].join("\n");
    }

    const callGemini = async () => {
      return fetch(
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
    };

    let parsed: Record<string, unknown> | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const geminiRes = await callGemini();

      if (!geminiRes.ok) {
        const errBody = await geminiRes.json().catch(() => null);
        const errMsg =
          typeof errBody?.error?.message === "string"
            ? errBody.error.message
            : geminiRes.statusText;
        console.error(
          `[assistant] Gemini error status=${geminiRes.status} message=${errMsg}`
        );

        if (geminiRes.status === 429) {
          return NextResponse.json(
            { error: "Gemini quota reached. Please wait a moment and try again." },
            { status: 429 }
          );
        }
        if (geminiRes.status >= 400 && geminiRes.status < 500) {
          return NextResponse.json(
            { error: `Invalid AI request: ${errMsg || "please check your inputs."}` },
            { status: 400 }
          );
        }
        if (attempt === 0) continue;
        return NextResponse.json(
          { error: "AI service is temporarily unavailable. Please try again." },
          { status: 502 }
        );
      }

      const geminiJson = await geminiRes.json().catch(() => null);
      const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText || typeof rawText !== "string") {
        console.error("[assistant] Gemini returned empty response");
        if (attempt === 0) continue;
        return NextResponse.json(
          { error: "AI returned an invalid response. Please try again." },
          { status: 502 }
        );
      }

      parsed = parseJsonTolerant(rawText);
      if (!parsed) {
        console.error("[assistant] Gemini returned unparseable JSON");
        if (attempt === 0) continue;
        return NextResponse.json(
          { error: "AI returned an invalid response. Please try again." },
          { status: 502 }
        );
      }
      break;
    }

    if (!parsed) {
      return NextResponse.json(
        { error: "AI returned an invalid response. Please try again." },
        { status: 502 }
      );
    }

    incrementAiUsage(user.id);

    if (mode === "skill_gap") {
      return NextResponse.json({
        mode,
        result: {
          existingSkills: toStringArray(parsed.existingSkills),
          skillsToLearn: toStringArray(parsed.skillsToLearn),
          learningPath: toStringArray(parsed.learningPath),
        },
        remaining: getRemainingAiCount(user.id),
      });
    }

    return NextResponse.json({
      mode,
      result: {
        categories: toStringArray(parsed.categories),
        questions: toStringArray(parsed.questions),
        whatToStudy: toStringArray(parsed.whatToStudy),
        tips: toStringArray(parsed.tips),
      },
      remaining: getRemainingAiCount(user.id),
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error in career assistant." },
      { status: 500 }
    );
  }
}
