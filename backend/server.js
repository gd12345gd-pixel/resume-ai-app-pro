import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import multer from "multer";
import mammoth from "mammoth";
import "pdf-parse/worker";
import { PDFParse } from "pdf-parse";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: "4mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL:
    process.env.OPENAI_BASE_URL ||
    "https://dashscope.aliyuncs.com/compatible-mode/v1",
});

function extractJsonFromText(text) {
  if (!text || typeof text !== "string") return null;

  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {}

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");

  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    const possibleJson = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(possibleJson);
    } catch {}
  }

  return null;
}

function normalizeNumber(value, fallback = 0) {
  const num = Number(value);
  if (Number.isNaN(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeArray(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item || "").trim())
    .filter(Boolean);
}

function decodeFileName(fileName) {
  if (!fileName) return "";
  try {
    return Buffer.from(fileName, "latin1").toString("utf8");
  } catch {
    return fileName;
  }
}

function cleanProblemItems(items) {
  const blockedWords = ["乱码", "格式异常", "编码异常"];
  return (Array.isArray(items) ? items : []).filter((item) => {
    const text =
      typeof item === "string"
        ? item
        : `${item?.title || ""} ${item?.evidence || ""} ${item?.reason || ""}`;
    return !blockedWords.some((word) => text.includes(word));
  });
}

function isNoiseLine(line) {
  const trimmed = String(line || "").trim();
  if (!trimmed) return false;

  if (/^---\s*\d+\s*of\s*\d+\s*---$/i.test(trimmed)) return true;
  if (/^--\s*\d+\s*of\s*\d+\s*--$/i.test(trimmed)) return true;
  if (/^第\s*\d+\s*页\s*\/\s*共\s*\d+\s*页$/i.test(trimmed)) return true;

  if (/^[A-Za-z0-9_-]{20,}$/.test(trimmed)) return true;

  if (
    /[A-Za-z]/.test(trimmed) &&
    /\d/.test(trimmed) &&
    /^[A-Za-z0-9~_\-]+$/.test(trimmed) &&
    trimmed.length >= 18
  ) {
    return true;
  }

  if (/([A-Za-z0-9]{5,}[-_~]?){3,}/.test(trimmed) && trimmed.length > 24) {
    return true;
  }

  if (/^[~_\-]{1,5}$/.test(trimmed)) return true;

  return false;
}

function removeGarbageLines(text) {
  const lines = String(text || "").split("\n");
  return lines.filter((line) => !isNoiseLine(line)).join("\n");
}

function mergeBrokenLines(text) {
  const lines = String(text || "").split("\n");
  const merged = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i].trim();

    if (!current) {
      merged.push("");
      continue;
    }

    const prev = merged.length ? merged[merged.length - 1] : "";

    const shouldMerge =
      prev &&
      !prev.endsWith("：") &&
      !prev.endsWith(":") &&
      !prev.endsWith("。") &&
      !prev.endsWith(".") &&
      !prev.endsWith("；") &&
      !prev.endsWith(";") &&
      !prev.endsWith("!") &&
      !prev.endsWith("？") &&
      !prev.startsWith("- ") &&
      !current.startsWith("- ") &&
      !/^\d+[、.]/.test(current) &&
      !/^#{1,6}\s/.test(current) &&
      current.length < 22;

    if (shouldMerge) {
      merged[merged.length - 1] = `${prev} ${current}`;
    } else {
      merged.push(current);
    }
  }

  return merged.join("\n");
}

function dedupeNeighborLines(text) {
  const lines = String(text || "").split("\n");
  const result = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const prev = result.length ? result[result.length - 1].trim() : "";

    if (trimmed && prev && trimmed === prev) continue;
    result.push(line);
  }

  return result.join("\n");
}

function removeRepeatedNoiseBlocks(text) {
  const lines = String(text || "").split("\n");
  const result = [];

  for (const line of lines) {
    const trimmed = line.trim();

    if (
      trimmed &&
      /^[A-Za-z0-9~_\-]+$/.test(trimmed) &&
      /[A-Za-z]/.test(trimmed) &&
      /\d/.test(trimmed) &&
      trimmed.length >= 18
    ) {
      continue;
    }

    result.push(line);
  }

  return result.join("\n");
}

function cleanResumeText(text) {
  if (!text) return "";

  let cleaned = String(text)
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[^\S\n]{2,}/g, " ");

  cleaned = removeGarbageLines(cleaned);
  cleaned = removeRepeatedNoiseBlocks(cleaned);
  cleaned = mergeBrokenLines(cleaned);
  cleaned = dedupeNeighborLines(cleaned);

  cleaned = cleaned
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+$/gm, "")
    .trim();

  return cleaned;
}

async function parseResumeFile(file) {
  if (!file) {
    throw new Error("No file uploaded");
  }

  const mimeType = file.mimetype;
  const originalName = (file.originalname || "").toLowerCase();

  if (mimeType === "application/pdf" || originalName.endsWith(".pdf")) {
    const parser = new PDFParse({
      data: new Uint8Array(file.buffer),
    });

    try {
      const result = await parser.getText();
      return cleanResumeText(result?.text || "");
    } finally {
      if (typeof parser.destroy === "function") {
        await parser.destroy();
      }
    }
  }

  if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    originalName.endsWith(".docx")
  ) {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    return cleanResumeText(result.value || "");
  }

  if (mimeType === "text/plain" || originalName.endsWith(".txt")) {
    return cleanResumeText(file.buffer.toString("utf-8"));
  }

  throw new Error("Unsupported file type");
}

function getVersionInstruction(version, isEnglish) {
  const safeVersion = version || "general";

  if (isEnglish) {
    if (safeVersion === "professional") {
      return `
Version goal: Professional Strength Version
- Emphasize domain knowledge, technical depth, tools, methods, and professionalism.
- Make the candidate look more solid, reliable, and role-ready.
- Keep the style professional and restrained.
`;
    }

    if (safeVersion === "achievement") {
      return `
Version goal: Achievement-Focused Version
- Emphasize measurable outcomes, improvements, responsibility, efficiency, and impact.
- Make the candidate appear more competitive and results-driven.
- Strengthen accomplishment framing wherever supported by the original content.
`;
    }

    return `
Version goal: General Version
- Keep the resume balanced, clear, and broadly suitable for standard applications.
- Balance readability, professionalism, and role relevance.
`;
  }

  if (safeVersion === "professional") {
    return `
版本目标：专业能力版
- 更强调专业知识、技术细节、工具方法、岗位相关能力。
- 让候选人看起来更稳、更专业、更符合岗位要求。
- 风格偏专业、克制、可靠。
`;
  }

  if (safeVersion === "achievement") {
    return `
版本目标：成果竞争力版
- 更强调成果、效率、影响、责任范围、改进幅度。
- 让候选人看起来更有竞争力、更有结果导向。
- 在原始内容允许的前提下，尽量强化“做成了什么”。
`;
  }

  return `
版本目标：通用版
- 保持整体均衡、清晰、易读，适合常规投递。
- 在表达、结构、岗位贴合度之间保持平衡。
`;
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, message: "Backend is running" });
});

app.post("/api/parse-resume", upload.single("resume"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const text = await parseResumeFile(req.file);

    if (!text) {
      return res.status(400).json({ error: "Could not extract text from file" });
    }

    const decodedFileName = decodeFileName(req.file.originalname || "");

    return res.json({
      text,
      fileName: decodedFileName,
    });
  } catch (error) {
    console.error("parse-resume error:", error?.message || error);

    return res.status(500).json({
      error:
        error.message === "Unsupported file type"
          ? "仅支持 PDF / DOCX / TXT 文件"
          : "简历解析失败，请更换文件后重试",
    });
  }
});

app.post("/api/optimize-resume", async (req, res) => {
  try {
    const { resume, targetJob, language, resumeVersion } = req.body;

    if (!resume || !String(resume).trim()) {
      return res.status(400).json({
        error:
          language === "en"
            ? "Resume content is required"
            : "简历内容不能为空",
      });
    }

    const cleanedResume = cleanResumeText(resume);
    const isEnglish = String(language || "").startsWith("en");
    const hasTargetJob = !!String(targetJob || "").trim();
    const versionInstruction = getVersionInstruction(resumeVersion, isEnglish);

    const systemPrompt = isEnglish
      ? `
You are a professional HR expert, recruiter, and career coach.

Your goal is to evaluate and optimize a resume into a more interview-ready version.

${versionInstruction}

Strict rules:
1. Every problem must be based on real content in the original resume.
2. Do NOT invent issues that do not exist.
3. Do NOT mention encoding issues, garbled text, formatting corruption, or乱码 unless they are truly present in the original text.
4. If you cite a problem, include a short original evidence snippet from the resume.
5. Do NOT invent achievements, projects, metrics, or tools.
6. You may improve wording, structure, and emphasis based only on the original content.
7. Return ONLY valid JSON.
8. The optimized resume must be written in clean Markdown format.
9. The "beforeAfterHighlights" should show 3 concrete examples of weak original phrasing vs improved phrasing.
10. If target role exists, perform a keyword gap analysis.
11. The optimized resume must follow this markdown structure as much as possible:
# Name
contact line
## Summary
## Education
## Experience
## Projects
## Skills
Use only the sections that make sense. Do not output empty sections.
12. Add a short "applicationAdvice" telling the user whether they should apply now, optimize first, or focus on a narrower role target.

Return JSON in this exact shape:
{
  "score": 72,
  "matchScore": 65,
  "summary": "short overall conclusion",
  "applicationAdvice": "actionable application advice",
  "problems": [
    {
      "title": "problem title",
      "evidence": "original snippet from resume",
      "reason": "why this hurts the resume"
    }
  ],
  "suggestions": ["suggestion 1", "suggestion 2", "suggestion 3"],
  "beforeAfterHighlights": [
    {
      "before": "original weak wording",
      "after": "improved wording"
    }
  ],
  "keywordGapAnalysis": {
    "matchedKeywords": ["keyword1", "keyword2"],
    "weakKeywords": ["keyword3"],
    "missingKeywords": ["keyword4", "keyword5"],
    "gapSuggestions": ["suggestion a", "suggestion b", "suggestion c"]
  },
  "optimizedResume": "markdown formatted resume",
  "revisionNotes": "detailed explanation in markdown"
}

Target role:
${targetJob?.trim() || "Not provided"}

Original resume:
${cleanedResume}
`
      : `
你是一个专业 HR、招聘顾问和职业教练。

你的目标是把用户简历评估并优化成更适合投递、更容易获得面试机会的版本。

${versionInstruction}

严格要求：
1. 所有问题都必须基于原始简历中真实存在的内容。
2. 不要编造原文中不存在的问题。
3. 除非原文里真的出现乱码、编码异常、文本损坏，否则绝对不要提“乱码”“格式损坏”“编码问题”。
4. 每个问题都要附带一小段来自原简历的“原文证据”。
5. 不要编造项目、成果、数据、工具、经历。
6. 只能基于原内容优化表达、结构、重点和专业度。
7. 只返回合法 JSON。
8. optimizedResume 必须输出为干净、结构清晰的 Markdown 简历格式。
9. beforeAfterHighlights 需要给出 3 组“原始表达 vs 优化表达”的具体例子。
10. 如果提供了目标岗位，必须做“岗位关键词缺口分析”。
11. optimizedResume 尽量遵循下面结构：
# 姓名
一行联系方式
## 个人概述
## 教育背景
## 实习/工作经历
## 项目经历
## 技能
只输出有内容的板块，不要输出空板块。
12. 增加一个 applicationAdvice 字段，告诉用户当前更适合立即投递、优化后再投递，还是建议收窄岗位方向。

请严格返回以下 JSON 结构：
{
  "score": 72,
  "matchScore": 65,
  "summary": "整体结论",
  "applicationAdvice": "投递建议",
  "problems": [
    {
      "title": "问题标题",
      "evidence": "原文证据",
      "reason": "为什么这会影响简历效果"
    }
  ],
  "suggestions": ["建议1", "建议2", "建议3"],
  "beforeAfterHighlights": [
    {
      "before": "原始表达",
      "after": "优化表达"
    }
  ],
  "keywordGapAnalysis": {
    "matchedKeywords": ["已匹配关键词1", "已匹配关键词2"],
    "weakKeywords": ["弱匹配关键词1"],
    "missingKeywords": ["缺失关键词1", "缺失关键词2"],
    "gapSuggestions": ["补强建议1", "补强建议2", "补强建议3"]
  },
  "optimizedResume": "Markdown 格式的优化后简历",
  "revisionNotes": "Markdown 格式的详细修改说明"
}

目标岗位：
${targetJob?.trim() || "未提供"}

原始简历：
${cleanedResume}
`;

    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || "qwen-plus",
      messages: [{ role: "system", content: systemPrompt }],
      temperature: 0.25,
      response_format: { type: "json_object" },
    });

    const text = completion?.choices?.[0]?.message?.content || "";
    const parsed = extractJsonFromText(text);

    if (!parsed) {
      return res.status(500).json({
        error: isEnglish
          ? "Model returned an invalid format. Please try again."
          : "模型返回格式异常，请重试。",
        raw: text,
      });
    }

    const cleanedProblems = cleanProblemItems(parsed.problems).map((item) => {
      if (typeof item === "string") {
        return {
          title: item,
          evidence: "",
          reason: "",
        };
      }

      return {
        title: String(item?.title || "").trim(),
        evidence: String(item?.evidence || "").trim(),
        reason: String(item?.reason || "").trim(),
      };
    });

    const beforeAfterHighlights = (Array.isArray(parsed.beforeAfterHighlights)
      ? parsed.beforeAfterHighlights
      : []
    ).map((item) => ({
      before: String(item?.before || "").trim(),
      after: String(item?.after || "").trim(),
    }));

    const keywordGapAnalysis = parsed.keywordGapAnalysis || {};

    return res.json({
      score: normalizeNumber(parsed.score, 0),
      matchScore: hasTargetJob ? normalizeNumber(parsed.matchScore, 0) : 0,
      summary: String(parsed.summary || "").trim(),
      applicationAdvice: String(parsed.applicationAdvice || "").trim(),
      problems: cleanedProblems,
      suggestions: normalizeArray(parsed.suggestions),
      beforeAfterHighlights,
      keywordGapAnalysis: {
        matchedKeywords: normalizeArray(keywordGapAnalysis.matchedKeywords),
        weakKeywords: normalizeArray(keywordGapAnalysis.weakKeywords),
        missingKeywords: normalizeArray(keywordGapAnalysis.missingKeywords),
        gapSuggestions: normalizeArray(keywordGapAnalysis.gapSuggestions),
      },
      optimizedResume: String(parsed.optimizedResume || "").trim(),
      revisionNotes: String(parsed.revisionNotes || "").trim(),
    });
  } catch (error) {
    console.error("optimize-resume error status:", error?.status);
    console.error("optimize-resume error message:", error?.message);
    console.error(
      "optimize-resume error details:",
      error?.error || error?.response || error
    );

    return res.status(500).json({
      error:
        req.body?.language === "en"
          ? "Server error, please try again later."
          : "服务器错误，请稍后重试。",
      debug: {
        status: error?.status || null,
        message: error?.message || "unknown error",
      },
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});