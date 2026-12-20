import { Document, Packer, Paragraph, TextRun } from "docx";
import { jsPDF } from "jspdf";

const SECTION_HEADINGS = new Set([
  "summary",
  "professional summary",
  "objective",
  "profile",
  "experience",
  "work experience",
  "professional experience",
  "employment",
  "skills",
  "technical skills",
  "core competencies",
  "projects",
  "key projects",
  "education",
  "certifications",
  "licenses",
  "achievements",
  "awards",
  "publications",
  "languages",
  "volunteer",
  "interests",
]);

function sanitizeFileName(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]+/g, "-");
  return cleaned || "resume";
}

function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 60) return false;
  const normalized = trimmed.replace(/[:\-–—]+$/, "").trim().toLowerCase();
  if (SECTION_HEADINGS.has(normalized)) return true;
  const hasLetters = /[A-Za-z]/.test(trimmed);
  return hasLetters && trimmed === trimmed.toUpperCase() && !/^[-*•]/.test(trimmed);
}

function parseBulletLine(line: string): string | null {
  const match = line.trim().match(/^(?:[-*•◦▪]|\d+\.)\s+(.+)$/);
  return match ? match[1].trim() : null;
}

export async function downloadResumeDocx(title: string, content: string): Promise<void> {
  const lines = content.split(/\r?\n/);
  const children: Paragraph[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      children.push(new Paragraph({ spacing: { after: 80 } }));
      continue;
    }

    if (isHeadingLine(trimmed)) {
      children.push(
        new Paragraph({
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: trimmed.replace(/[:]+$/, "").toUpperCase(),
              bold: true,
              font: "Arial",
              size: 24,
            }),
          ],
        })
      );
      continue;
    }

    const bulletText = parseBulletLine(trimmed);
    if (bulletText !== null) {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          indent: { left: 360 },
          children: [
            new TextRun({
              text: `• ${bulletText}`,
              font: "Arial",
              size: 21,
            }),
          ],
        })
      );
      continue;
    }

    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: trimmed,
            font: "Arial",
            size: 21,
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sanitizeFileName(title)}.docx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadResumePdf(title: string, content: string): void {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margin = 48;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      y += 8;
      continue;
    }

    if (isHeadingLine(trimmed)) {
      y += 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      const heading = trimmed.replace(/[:]+$/, "").toUpperCase();
      const wrapped = doc.splitTextToSize(heading, maxWidth) as string[];
      for (const w of wrapped) {
        ensureSpace(16);
        doc.text(w, margin, y);
        y += 16;
      }
      y += 2;
      continue;
    }

    const bulletText = parseBulletLine(trimmed);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    if (bulletText !== null) {
      const wrapped = doc.splitTextToSize(`• ${bulletText}`, maxWidth - 14) as string[];
      for (const w of wrapped) {
        ensureSpace(14);
        doc.text(w, margin + 14, y);
        y += 14;
      }
      continue;
    }

    const wrapped = doc.splitTextToSize(trimmed, maxWidth) as string[];
    for (const w of wrapped) {
      ensureSpace(14);
      doc.text(w, margin, y);
      y += 14;
    }
  }

  doc.save(`${sanitizeFileName(title)}.pdf`);
}
