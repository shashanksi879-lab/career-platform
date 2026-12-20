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
          error: `You've reached the daily limit of ${DAILY_AI_LIMIT} AI resume requests. Please try again tomorrow.`,
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI tailoring is not configured on the server." },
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
    const suggestedChanges = toStringArray(body.suggestedChanges).slice(0, 10);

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
        { error: "The selected resume has too little text to tailor." },
        { status: 400 }
      );
    }

    const today = getTodayKey();
    const prompt = [
      "You are an expert technical recruiter and ATS resume writer.",
      `Today's date is ${today}. Do NOT flag or alter dates on or before ${today} as future dates.`,
      "You MUST actively tailor and rewrite the resume for the target company and role (do NOT return the original text unchanged unless it is already 100% optimal):",
      "- Rewrite the summary/objective specifically for the target role.",
      "- Reorder skills and projects so the most relevant ones for the target role appear first.",
      "- Strengthen bullet points with clear, strong action verbs.",
      "- Apply any analysis suggestions below that do not require new facts (e.g., shorten non-technical sections, put technical content first).",
      "- Keep ATS-friendly formatting with clear section headings and natural keyword placement.",
      "STRICT RULES:",
      "- NEVER invent skills, tools, employers, dates, degrees, metrics, or experience.",
      "- NEVER change or upgrade role titles, award names, or placements (e.g., keep \"Creative Domain Member\" exactly as in the original).",
      "- NEVER remove awards, placements, or hackathon results. Trim only non-technical descriptions.",
      "- Do NOT add descriptions to items that had none, and do NOT add technical details (tools, optimizations) that are not in the original.",
      "- Use ONLY facts explicitly present in the original resume.",
      "- If a bullet would need a number or metric that is not in the original resume, keep it without a number.",
      "- In \"changes\", list the concrete edits you made. If nothing needs changing, explain why in \"changes\".",
      "- In \"needsReview\", list any line that was reworded in a way that could change its meaning (empty array if none).",
      "",
      `Target Company: ${company}`,
      `Target Role: ${role}`,
      jobDescription ? `\nJob Description:\n${jobDescription}` : "",
      suggestedChanges.length > 0
        ? `\nAnalysis Suggestions to Apply (where possible without inventing facts):\n- ${suggestedChanges.join("\n- ")}`
        : "",
      `\nOriginal Resume Text:\n${resumeText}`,
      "",
      "Return ONLY valid JSON with this exact schema:",
      "{",
      '  "tailoredText": string,',
      '  "changes": string[],',
      '  "needsReview": string[]',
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
        { error: "AI tailoring failed. Please try again." },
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

    const tailoredText =
      typeof parsed.tailoredText === "string" ? parsed.tailoredText.trim() : "";
    const changes = toStringArray(parsed.changes);
    const needsReview = toStringArray(parsed.needsReview);

    if (!tailoredText) {
      return NextResponse.json(
        { error: "AI returned an empty tailored resume. Please try again." },
        { status: 502 }
      );
    }

    const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
    const unchanged = normalize(tailoredText) === normalize(resumeText);

    incrementAiUsage(user.id);

    return NextResponse.json({
      tailoredText,
      unchanged,
      changes:
        unchanged && changes.length === 0
          ? ["No changes were needed because the resume already aligns with the target role."]
          : changes,
      needsReview,
      remaining: getRemainingAiCount(user.id),
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error tailoring resume." },
      { status: 500 }
    );
  }
}
