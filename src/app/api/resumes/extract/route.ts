import { NextRequest, NextResponse } from "next/server";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 5 MB limit." },
        { status: 400 }
      );
    }

    const fileName = file.name.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    let extractedText = "";

    if (fileName.endsWith(".pdf") || file.type === "application/pdf") {
      const parser = new PDFParse({ data: buffer });
      try {
        const result = await parser.getText();
        extractedText = (result.text ?? "").trim();
      } finally {
        await parser.destroy().catch(() => {});
      }
    } else if (
      fileName.endsWith(".docx") ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = (result.value ?? "").trim();
    } else {
      return NextResponse.json(
        { error: "Only PDF and DOCX files are supported." },
        { status: 400 }
      );
    }

    if (!extractedText || extractedText.length < 10) {
      return NextResponse.json(
        {
          error:
            "No text could be extracted. This looks like a scanned or image-based PDF. Please upload a text-based PDF or DOCX.",
        },
        { status: 422 }
      );
    }

    const defaultTitle = file.name.replace(/\.(pdf|docx)$/i, "") || "My Resume";

    return NextResponse.json({
      title: defaultTitle,
      content: extractedText,
    });
  } catch (err) {
    console.error("[/api/resumes/extract] Extraction error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to extract resume text.",
      },
      { status: 500 }
    );
  }
}
