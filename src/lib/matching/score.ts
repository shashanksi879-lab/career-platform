const SKILLS_DICTIONARY = [
  "javascript",
  "typescript",
  "python",
  "java",
  "go",
  "golang",
  "rust",
  "c++",
  "c#",
  ".net",
  "ruby",
  "rails",
  "php",
  "laravel",
  "swift",
  "kotlin",
  "dart",
  "flutter",
  "react",
  "react native",
  "next.js",
  "nextjs",
  "vue",
  "angular",
  "svelte",
  "node.js",
  "nodejs",
  "express",
  "nestjs",
  "django",
  "fastapi",
  "flask",
  "spring",
  "spring boot",
  "html",
  "css",
  "tailwind",
  "sass",
  "sql",
  "postgresql",
  "postgres",
  "mysql",
  "sqlite",
  "mongodb",
  "redis",
  "elasticsearch",
  "graphql",
  "rest",
  "grpc",
  "aws",
  "gcp",
  "azure",
  "docker",
  "kubernetes",
  "terraform",
  "ansible",
  "ci/cd",
  "github actions",
  "jenkins",
  "linux",
  "git",
  "prisma",
  "supabase",
  "firebase",
  "kafka",
  "rabbitmq",
  "spark",
  "pandas",
  "numpy",
  "pytorch",
  "tensorflow",
  "machine learning",
  "deep learning",
  "llm",
  "ai",
  "nlp",
  "data science",
  "analytics",
  "tableau",
  "power bi",
  "figma",
  "ui/ux",
  "product management",
  "agile",
  "scrum",
  "jira",
  "playwright",
  "cypress",
  "jest",
  "vitest",
  "pytest",
  "microservices",
  "serverless",
];

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "was",
  "were",
  "will",
  "have",
  "has",
  "had",
  "not",
  "but",
  "you",
  "your",
  "our",
  "their",
  "they",
  "who",
  "what",
  "when",
  "where",
  "which",
  "how",
  "all",
  "any",
  "can",
  "may",
  "must",
  "should",
  "would",
  "could",
  "about",
  "into",
  "over",
  "such",
  "than",
  "then",
  "them",
  "these",
  "those",
  "role",
  "team",
  "work",
  "working",
  "experience",
  "years",
  "year",
  "job",
  "company",
  "looking",
  "join",
  "build",
  "using",
  "skills",
  "required",
  "preferred",
  "including",
  "ability",
  "strong",
  "good",
]);

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function extractSkills(normalizedText: string): Set<string> {
  const found = new Set<string>();
  for (const skill of SKILLS_DICTIONARY) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    if (regex.test(normalizedText)) {
      found.add(skill);
    }
  }
  return found;
}

function extractKeywords(normalizedText: string): Set<string> {
  const tokens = normalizedText.match(/[a-z0-9+#.]{3,}/g) ?? [];
  const keywords = new Set<string>();
  for (const token of tokens) {
    if (!STOP_WORDS.has(token)) {
      keywords.add(token);
    }
  }
  return keywords;
}

export interface JobMatchScore {
  score: number;
  limitedInfo: boolean;
}

export function computeJobMatch(
  resumeText: string,
  job: { title: string; description?: string | null }
): JobMatchScore {
  const cleanResume = normalizeText(resumeText);
  const cleanTitle = normalizeText(job.title || "");
  const cleanDesc = normalizeText(job.description || "");
  const limitedInfo = !cleanDesc;

  if (!cleanResume || !cleanTitle) {
    return { score: 0, limitedInfo };
  }

  const jobText = limitedInfo ? cleanTitle : `${cleanTitle} ${cleanDesc}`;
  const resumeSkills = extractSkills(cleanResume);
  const jobSkills = extractSkills(jobText);

  let skillScore = 0;
  if (jobSkills.size > 0) {
    let matchedSkills = 0;
    for (const skill of jobSkills) {
      if (resumeSkills.has(skill)) matchedSkills += 1;
    }
    skillScore = matchedSkills / jobSkills.size;
  }

  const resumeKeywords = extractKeywords(cleanResume);
  const jobKeywords = extractKeywords(jobText);
  let keywordScore = 0;
  if (jobKeywords.size > 0) {
    let matchedKeywords = 0;
    for (const kw of jobKeywords) {
      if (resumeKeywords.has(kw)) matchedKeywords += 1;
    }
    keywordScore = matchedKeywords / Math.min(jobKeywords.size, 35);
  }

  const combined =
    jobSkills.size > 0
      ? skillScore * 0.65 + Math.min(1, keywordScore) * 0.35
      : Math.min(1, keywordScore);

  const score = Math.max(0, Math.min(100, Math.round(combined * 100)));
  return { score, limitedInfo };
}
