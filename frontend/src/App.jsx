import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import html2pdf from "html2pdf.js";
import { saveAs } from "file-saver";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
} from "docx";

function getScoreMeta(score, t) {
  if (score === null || score === undefined) {
    return {
      color: "#6b7280",
      bg: "#f3f4f6",
      label: t("scorePendingLabel"),
      desc: t("scorePendingDesc"),
    };
  }

  if (score >= 85) {
    return {
      color: "#166534",
      bg: "#dcfce7",
      label: t("scoreExcellentLabel"),
      desc: t("scoreExcellentDesc"),
    };
  }

  if (score >= 70) {
    return {
      color: "#92400e",
      bg: "#fef3c7",
      label: t("scoreGoodLabel"),
      desc: t("scoreGoodDesc"),
    };
  }

  return {
    color: "#b91c1c",
    bg: "#fee2e2",
    label: t("scoreWeakLabel"),
    desc: t("scoreWeakDesc"),
  };
}

function parseResumeMarkdown(markdown) {
  const text = String(markdown || "").trim();
  if (!text) {
    return {
      name: "",
      contact: "",
      sections: [],
    };
  }

  const lines = text.split("\n");
  let name = "";
  let contact = "";
  const sections = [];

  let currentSection = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;

    if (!name && line.startsWith("# ")) {
      name = line.replace(/^#\s+/, "").trim();
      continue;
    }

    if (!contact && !line.startsWith("## ")) {
      contact = line;
      continue;
    }

    if (line.startsWith("## ")) {
      currentSection = {
        title: line.replace(/^##\s+/, "").trim(),
        content: [],
      };
      sections.push(currentSection);
      continue;
    }

    if (currentSection) {
      currentSection.content.push(line);
    }
  }

  return {
    name,
    contact,
    sections,
  };
}

function ResumeTemplatePreview({ data, previewMode = false }) {
  const wrapperStyle = {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "20px",
    minHeight: "520px",
    boxSizing: "border-box",
    overflow: "hidden",
  };

  const sectionTitleStyle = {
    fontSize: "18px",
    fontWeight: 800,
    marginTop: "18px",
    marginBottom: "10px",
    paddingBottom: "6px",
    borderBottom: "1px solid #d1d5db",
  };

  const itemStyle = {
    marginBottom: "8px",
    lineHeight: 1.8,
    fontSize: "14px",
    color: "#111827",
  };

  const visibleSections = previewMode ? data.sections.slice(0, 2) : data.sections;

  return (
    <div style={wrapperStyle}>
      {data.name ? (
        <div style={{ fontSize: "26px", fontWeight: 800, marginBottom: "8px" }}>
          {data.name}
        </div>
      ) : null}

      {data.contact ? (
        <div
          style={{
            fontSize: "13px",
            color: "#374151",
            paddingBottom: "12px",
            borderBottom: "1px solid #d1d5db",
            marginBottom: "14px",
          }}
        >
          {data.contact}
        </div>
      ) : null}

      {visibleSections.map((section, index) => (
        <div key={`${section.title}-${index}`}>
          <div style={sectionTitleStyle}>{section.title}</div>
          <div>
            {section.content.map((item, idx) => {
              const isBullet = item.startsWith("- ") || item.startsWith("* ");
              if (isBullet) {
                return (
                  <div key={idx} style={{ ...itemStyle, paddingLeft: "16px", position: "relative" }}>
                    <span style={{ position: "absolute", left: 0, top: 0 }}>•</span>
                    {item.replace(/^[-*]\s+/, "")}
                  </div>
                );
              }

              return (
                <div key={idx} style={itemStyle}>
                  {item}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const { t, i18n } = useTranslation();
  const fileInputRef = useRef(null);
  const resumeRef = useRef(null);

  const [resume, setResume] = useState("");
  const [targetJob, setTargetJob] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [resumeVersion, setResumeVersion] = useState("general");

  const [score, setScore] = useState(null);
  const [matchScore, setMatchScore] = useState(null);
  const [summary, setSummary] = useState("");
  const [applicationAdvice, setApplicationAdvice] = useState("");
  const [problems, setProblems] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [beforeAfterHighlights, setBeforeAfterHighlights] = useState([]);
  const [keywordGapAnalysis, setKeywordGapAnalysis] = useState({
    matchedKeywords: [],
    weakKeywords: [],
    missingKeywords: [],
    gapSuggestions: [],
  });
  const [optimizedResume, setOptimizedResume] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");
  const [historyList, setHistoryList] = useState([]);

  const [isPro, setIsPro] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [loadingText, setLoadingText] = useState("");

  const HISTORY_KEY = "resume_ai_history_v1";

  useEffect(() => {
    const savedLanguage = localStorage.getItem("app_language");
    if (savedLanguage && savedLanguage !== i18n.language) {
      i18n.changeLanguage(savedLanguage);
    }
  }, [i18n]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      setHistoryList(Array.isArray(parsed) ? parsed : []);
    } catch {
      setHistoryList([]);
    }
  }, []);

  const isEnglish = i18n.language?.startsWith("en");

  const loadingSteps = useMemo(
    () =>
      isEnglish
        ? [
            "Parsing resume structure...",
            "Analyzing job match...",
            "Improving wording...",
            "Strengthening competitiveness...",
            "Generating final version...",
          ]
        : [
            "正在解析简历结构...",
            "正在分析岗位匹配...",
            "正在优化表达...",
            "正在增强竞争力...",
            "正在生成最终版本...",
          ],
    [isEnglish]
  );

  const versionDescriptionMap = useMemo(
    () => ({
      general: t("resumeVersionGeneralDesc"),
      professional: t("resumeVersionProfessionalDesc"),
      achievement: t("resumeVersionAchievementDesc"),
    }),
    [t]
  );

  const changeLanguage = (lang) => {
    i18n.changeLanguage(lang);
    localStorage.setItem("app_language", lang);
  };

  const resetResult = () => {
    setScore(null);
    setMatchScore(null);
    setSummary("");
    setApplicationAdvice("");
    setProblems([]);
    setSuggestions([]);
    setBeforeAfterHighlights([]);
    setKeywordGapAnalysis({
      matchedKeywords: [],
      weakKeywords: [],
      missingKeywords: [],
      gapSuggestions: [],
    });
    setOptimizedResume("");
    setRevisionNotes("");
    setIsPro(false);
  };

  const saveToHistory = (record) => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      const next = [record, ...(Array.isArray(parsed) ? parsed : [])].slice(0, 12);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      setHistoryList(next);
    } catch {
      // ignore
    }
  };

  const handleRestoreHistory = (item) => {
    setResume(item.resume || "");
    setTargetJob(item.targetJob || "");
    setResumeVersion(item.resumeVersion || "general");
    setScore(item.score ?? null);
    setMatchScore(item.matchScore ?? null);
    setSummary(item.summary || "");
    setApplicationAdvice(item.applicationAdvice || "");
    setProblems(item.problems || []);
    setSuggestions(item.suggestions || []);
    setBeforeAfterHighlights(item.beforeAfterHighlights || []);
    setKeywordGapAnalysis(
      item.keywordGapAnalysis || {
        matchedKeywords: [],
        weakKeywords: [],
        missingKeywords: [],
        gapSuggestions: [],
      }
    );
    setOptimizedResume(item.optimizedResume || "");
    setRevisionNotes(item.revisionNotes || "");
    setIsPro(true);
  };

  const handleDeleteHistory = (id) => {
    const next = historyList.filter((item) => item.id !== id);
    setHistoryList(next);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  };

  const runOptimize = async () => {
    setError("");
    resetResult();

    if (!resume.trim()) {
      setError(t("resumeRequired"));
      return;
    }

    setLoading(true);
    setProgress(0);
    setLoadingText(loadingSteps[0]);

    let stepIndex = 0;
    const interval = setInterval(() => {
      stepIndex += 1;
      setProgress((prev) => Math.min(prev + 12, 90));
      setLoadingText(loadingSteps[stepIndex % loadingSteps.length]);
    }, 800);

    try {
      const response = await fetch("http://localhost:3001/api/optimize-resume", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          resume,
          targetJob,
          language: isEnglish ? "en" : "zh",
          resumeVersion,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || t("requestFailed"));
      }

      setScore(typeof data.score === "number" ? data.score : null);
      setMatchScore(typeof data.matchScore === "number" ? data.matchScore : null);
      setSummary(data.summary || "");
      setApplicationAdvice(data.applicationAdvice || "");
      setProblems(Array.isArray(data.problems) ? data.problems : []);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      setBeforeAfterHighlights(
        Array.isArray(data.beforeAfterHighlights) ? data.beforeAfterHighlights : []
      );
      setKeywordGapAnalysis({
        matchedKeywords: data?.keywordGapAnalysis?.matchedKeywords || [],
        weakKeywords: data?.keywordGapAnalysis?.weakKeywords || [],
        missingKeywords: data?.keywordGapAnalysis?.missingKeywords || [],
        gapSuggestions: data?.keywordGapAnalysis?.gapSuggestions || [],
      });
      setOptimizedResume(data.optimizedResume || "");
      setRevisionNotes(data.revisionNotes || "");
      setProgress(100);
      setLoadingText(t("loadingDone"));

      saveToHistory({
        id: `${Date.now()}`,
        createdAt: new Date().toISOString(),
        resume,
        targetJob,
        resumeVersion,
        score: typeof data.score === "number" ? data.score : null,
        matchScore: typeof data.matchScore === "number" ? data.matchScore : null,
        summary: data.summary || "",
        applicationAdvice: data.applicationAdvice || "",
        problems: Array.isArray(data.problems) ? data.problems : [],
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
        beforeAfterHighlights: Array.isArray(data.beforeAfterHighlights)
          ? data.beforeAfterHighlights
          : [],
        keywordGapAnalysis: {
          matchedKeywords: data?.keywordGapAnalysis?.matchedKeywords || [],
          weakKeywords: data?.keywordGapAnalysis?.weakKeywords || [],
          missingKeywords: data?.keywordGapAnalysis?.missingKeywords || [],
          gapSuggestions: data?.keywordGapAnalysis?.gapSuggestions || [],
        },
        optimizedResume: data.optimizedResume || "",
        revisionNotes: data.revisionNotes || "",
      });
    } catch (err) {
      setError(err.message || t("requestFailed"));
    } finally {
      clearInterval(interval);
      setTimeout(() => {
        setLoading(false);
        setProgress(0);
        setLoadingText("");
      }, 400);
    }
  };

  const handleOptimize = async () => {
    await runOptimize();
  };

  const handleRegenerate = async () => {
    await runOptimize();
  };

  const handleFillDemo = () => {
    resetResult();
    setError("");
    setUploadedFileName("");

    if (isEnglish) {
      setTargetJob("Frontend Engineer");
      setResume(`John Doe
Phone: 123456789
Email: john@example.com

Work Experience
ABC Company
Responsible for frontend development, page implementation, and bug fixing.

Project Experience
E-commerce Website
Participated in frontend page development and API integration.

Skills
JavaScript, React, HTML, CSS`);
    } else {
      setTargetJob("前端开发工程师");
      setResume(`张三
电话：123456789
邮箱：zhangsan@example.com

工作经历
ABC公司
负责前端开发、页面实现和 bug 修复。

项目经历
电商网站
参与前端页面开发和接口联调。

技能
JavaScript、React、HTML、CSS`);
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    resetResult();

    try {
      setUploading(true);

      const formData = new FormData();
      formData.append("resume", file);

      const response = await fetch("http://localhost:3001/api/parse-resume", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || t("uploadFailed"));
      }

      setResume(data.text || "");
      setUploadedFileName(data.fileName || file.name || "");
    } catch (err) {
      setError(err.message || t("uploadFailed"));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const handleUnlock = () => {
    setIsPro(true);
  };

  const handleCopyOptimizedResume = async () => {
    try {
      await navigator.clipboard.writeText(optimizedResume || "");
      alert(t("copied"));
    } catch {
      alert(t("copyFailed"));
    }
  };

  const handleExportPDF = () => {
    if (!resumeRef.current) return;

    const opt = {
      margin: 10,
      filename: "optimized-resume.pdf",
      image: { type: "jpeg", quality: 1 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    };

    html2pdf().set(opt).from(resumeRef.current).save();
  };

  const handleExportDOCX = async () => {
    const data = parsedResumePreview;
    if (!data?.name && (!data?.sections || data.sections.length === 0)) return;

    const children = [];

    if (data.name) {
      children.push(
        new Paragraph({
          text: data.name,
          heading: HeadingLevel.TITLE,
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
        })
      );
    }

    if (data.contact) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: data.contact, size: 20, color: "555555" })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 300 },
        })
      );
    }

    data.sections.forEach((section) => {
      children.push(
        new Paragraph({
          text: section.title,
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 240, after: 120 },
        })
      );

      section.content.forEach((item) => {
        const isBullet = item.startsWith("- ") || item.startsWith("* ");
        const contentText = item.replace(/^[-*]\s+/, "");

        if (isBullet) {
          children.push(
            new Paragraph({
              text: contentText,
              bullet: { level: 0 },
              spacing: { after: 80 },
            })
          );
        } else {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: contentText, size: 22 })],
              spacing: { after: 80 },
            })
          );
        }
      });
    });

    const doc = new Document({
      sections: [
        {
          properties: {},
          children,
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, "optimized-resume.docx");
  };

  const scoreMeta = getScoreMeta(score, t);
  const showMatchScore = targetJob.trim() && matchScore !== null;
  const previewSuggestions = suggestions.slice(0, 2);
  const previewRevisionNotes = revisionNotes
    ? revisionNotes.split("\n").slice(0, 5).join("\n")
    : "";

  const parsedResumePreview = useMemo(
    () => parseResumeMarkdown(optimizedResume),
    [optimizedResume]
  );

  const containerStyle = {
    minHeight: "100vh",
    background: "#f3f4f6",
    color: "#111827",
    padding: "32px 16px",
    boxSizing: "border-box",
  };

  const cardStyle = {
    maxWidth: "1240px",
    margin: "0 auto",
    background: "#ffffff",
    borderRadius: "24px",
    boxShadow: "0 12px 40px rgba(0,0,0,0.08)",
    padding: "28px",
    boxSizing: "border-box",
  };

  const topBarStyle = {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "16px",
    flexWrap: "wrap",
    marginBottom: "24px",
  };

  const titleStyle = {
    margin: 0,
    fontSize: "44px",
    lineHeight: 1.08,
    fontWeight: 800,
    letterSpacing: "-0.02em",
  };

  const subtitleStyle = {
    margin: "10px 0 0 0",
    fontSize: "15px",
    color: "#6b7280",
  };

  const langButtonStyle = (active) => ({
    border: active ? "1px solid #111827" : "1px solid #d1d5db",
    background: active ? "#111827" : "#ffffff",
    color: active ? "#ffffff" : "#111827",
    borderRadius: "10px",
    padding: "8px 14px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: 600,
  });

  const labelStyle = {
    display: "block",
    fontWeight: 700,
    marginBottom: "8px",
    fontSize: "14px",
  };

  const inputStyle = {
    width: "100%",
    padding: "14px 16px",
    borderRadius: "14px",
    border: "1px solid #d1d5db",
    outline: "none",
    fontSize: "14px",
    boxSizing: "border-box",
    background: "#ffffff",
  };

  const selectStyle = {
    ...inputStyle,
    cursor: "pointer",
  };

  const textareaStyle = {
    ...inputStyle,
    minHeight: "520px",
    resize: "vertical",
    fontFamily: "inherit",
    lineHeight: 1.65,
  };

  const buttonRowStyle = {
    display: "flex",
    gap: "12px",
    flexWrap: "wrap",
    marginTop: "12px",
  };

  const primaryButtonStyle = {
    background: "#111827",
    color: "#ffffff",
    border: "none",
    borderRadius: "12px",
    padding: "12px 18px",
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
  };

  const secondaryButtonStyle = {
    background: "#ffffff",
    color: "#111827",
    border: "1px solid #d1d5db",
    borderRadius: "12px",
    padding: "12px 18px",
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
  };

  const unlockButtonStyle = {
    background: "#111827",
    color: "#ffffff",
    border: "none",
    borderRadius: "12px",
    padding: "12px 18px",
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
    marginTop: "12px",
  };

  const copyButtonStyle = {
    background: "#ffffff",
    color: "#111827",
    border: "1px solid #d1d5db",
    borderRadius: "12px",
    padding: "10px 14px",
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
  };

  const fileChipStyle = {
    display: "inline-block",
    marginTop: "12px",
    fontSize: "13px",
    color: "#374151",
    background: "#f3f4f6",
    border: "1px solid #e5e7eb",
    borderRadius: "999px",
    padding: "6px 12px",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  };

  const errorStyle = {
    marginTop: "16px",
    padding: "12px 14px",
    borderRadius: "12px",
    background: "#fef2f2",
    border: "1px solid #fecaca",
    color: "#b91c1c",
    fontSize: "14px",
  };

  const progressWrapStyle = {
    marginTop: "16px",
  };

  const progressBarBgStyle = {
    height: "8px",
    background: "#e5e7eb",
    borderRadius: "999px",
    overflow: "hidden",
  };

  const progressBarFillStyle = {
    height: "100%",
    background: "#111827",
    transition: "width 0.35s ease",
  };

  const progressTextStyle = {
    marginTop: "8px",
    fontSize: "13px",
    color: "#6b7280",
  };

  const sectionStyle = {
    marginTop: "24px",
    padding: "20px",
    background: "#f9fafb",
    borderRadius: "18px",
    border: "1px solid #e5e7eb",
  };

  const scoreGridStyle = {
    display: "grid",
    gridTemplateColumns: "minmax(260px, 340px) 1fr",
    gap: "16px",
    marginTop: "24px",
  };

  const scoreBigCardStyle = {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "20px",
    padding: "22px",
  };

  const scoreLabelPillStyle = {
    display: "inline-block",
    marginTop: "12px",
    padding: "6px 10px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 700,
    color: scoreMeta.color,
    background: scoreMeta.bg,
  };

  const scoreNumberStyle = {
    fontSize: "52px",
    fontWeight: 800,
    margin: "12px 0 0 0",
    lineHeight: 1,
  };

  const scoreDescStyle = {
    marginTop: "10px",
    color: "#6b7280",
    fontSize: "14px",
    lineHeight: 1.6,
  };

  const scoreSideCardStyle = {
    background: "#fff7ed",
    border: "1px solid #fdba74",
    borderRadius: "20px",
    padding: "20px",
  };

  const compareGridStyle = {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "18px",
    marginTop: "24px",
  };

  const compareCardStyle = {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "18px",
    minHeight: "620px",
    boxSizing: "border-box",
  };

  const compareHeaderStyle = {
    marginTop: 0,
    marginBottom: "12px",
    fontSize: "28px",
    fontWeight: 800,
    letterSpacing: "-0.02em",
  };

  const compareSubStyle = {
    marginTop: "-4px",
    marginBottom: "12px",
    color: "#6b7280",
    fontSize: "13px",
  };

  const paywallBoxStyle = {
    marginTop: "16px",
    padding: "16px",
    borderRadius: "14px",
    background: "#fff7ed",
    border: "1px solid #fdba74",
  };

  const warningTextStyle = {
    color: "#b45309",
    fontWeight: 700,
    margin: 0,
    fontSize: "14px",
  };

  const hintTextStyle = {
    color: "#6b7280",
    marginTop: "8px",
    marginBottom: 0,
    fontSize: "14px",
    lineHeight: 1.6,
  };

  const diagnosticsGridStyle = {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "14px",
    marginTop: "12px",
  };

  const diagnosticItemStyle = {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
  };

  const diagnosticTitleStyle = {
    fontSize: "14px",
    fontWeight: 700,
    marginBottom: "8px",
  };

  const smallMutedStyle = {
    fontSize: "13px",
    color: "#6b7280",
    lineHeight: 1.6,
  };

  const highlightsGridStyle = {
    display: "grid",
    gap: "12px",
    marginTop: "14px",
  };

  const highlightItemStyle = {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
  };

  const badgeBeforeStyle = {
    display: "inline-block",
    fontSize: "12px",
    fontWeight: 700,
    color: "#92400e",
    background: "#fef3c7",
    borderRadius: "999px",
    padding: "4px 8px",
    marginBottom: "8px",
  };

  const badgeAfterStyle = {
    display: "inline-block",
    fontSize: "12px",
    fontWeight: 700,
    color: "#166534",
    background: "#dcfce7",
    borderRadius: "999px",
    padding: "4px 8px",
    marginBottom: "8px",
  };

  const keywordGridStyle = {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: "14px",
    marginTop: "14px",
  };

  const keywordCardStyle = {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
  };

  const tagWrapStyle = {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginTop: "10px",
  };

  const tagStyle = (kind) => {
    const map = {
      matched: { bg: "#dcfce7", color: "#166534" },
      weak: { bg: "#fef3c7", color: "#92400e" },
      missing: { bg: "#fee2e2", color: "#b91c1c" },
    };
    return {
      display: "inline-block",
      padding: "6px 10px",
      borderRadius: "999px",
      fontSize: "12px",
      fontWeight: 700,
      background: map[kind].bg,
      color: map[kind].color,
    };
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <div style={topBarStyle}>
          <div>
            <h1 style={titleStyle}>{t("appName")}</h1>
            <p style={subtitleStyle}>{t("subtitle")}</p>
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={() => changeLanguage("zh")}
              style={langButtonStyle(!isEnglish)}
            >
              中文
            </button>
            <button
              type="button"
              onClick={() => changeLanguage("en")}
              style={langButtonStyle(isEnglish)}
            >
              English
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gap: "14px" }}>
          <div>
            <label style={labelStyle}>{t("targetJobLabel")}</label>
            <input
              type="text"
              value={targetJob}
              onChange={(e) => setTargetJob(e.target.value)}
              placeholder={t("targetJobPlaceholder")}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>{t("resumeVersionLabel")}</label>
            <select
              value={resumeVersion}
              onChange={(e) => setResumeVersion(e.target.value)}
              style={selectStyle}
            >
              <option value="general">{t("resumeVersionGeneral")}</option>
              <option value="professional">{t("resumeVersionProfessional")}</option>
              <option value="achievement">{t("resumeVersionAchievement")}</option>
            </select>
            <div style={{ marginTop: "8px", fontSize: "13px", color: "#6b7280" }}>
              {versionDescriptionMap[resumeVersion]}
            </div>
          </div>
        </div>

        <div style={buttonRowStyle}>
          <button
            type="button"
            onClick={handleUploadClick}
            disabled={uploading}
            style={secondaryButtonStyle}
          >
            {uploading ? t("uploading") : t("uploadButton")}
          </button>

          <button type="button" onClick={handleFillDemo} style={secondaryButtonStyle}>
            {t("fillDemo")}
          </button>

          <button
            type="button"
            onClick={handleOptimize}
            disabled={loading || uploading}
            style={{
              ...primaryButtonStyle,
              opacity: loading || uploading ? 0.7 : 1,
              cursor: loading || uploading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? t("optimizing") : t("optimizeButton")}
          </button>

          <button
            type="button"
            onClick={handleRegenerate}
            disabled={loading || uploading || !resume.trim()}
            style={{
              ...secondaryButtonStyle,
              opacity: loading || uploading || !resume.trim() ? 0.7 : 1,
              cursor: loading || uploading || !resume.trim() ? "not-allowed" : "pointer",
            }}
          >
            {t("regenerateButton")}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt"
            style={{ display: "none" }}
            onChange={handleFileUpload}
          />
        </div>

        {loading && (
          <div style={progressWrapStyle}>
            <div style={progressBarBgStyle}>
              <div style={{ ...progressBarFillStyle, width: `${progress}%` }} />
            </div>
            <div style={progressTextStyle}>{loadingText}</div>
          </div>
        )}

        {uploadedFileName ? (
          <div style={fileChipStyle}>
            {t("uploadedFile")}：{uploadedFileName}
          </div>
        ) : null}

        {error ? <div style={errorStyle}>{error}</div> : null}

        {(score !== null || showMatchScore) && (
          <div style={scoreGridStyle}>
            <div style={scoreBigCardStyle}>
              <div style={{ fontSize: "14px", color: "#6b7280", fontWeight: 700 }}>
                {t("resumeScore")}
              </div>
              <div style={scoreNumberStyle}>{score}/100</div>
              <div style={scoreLabelPillStyle}>{scoreMeta.label}</div>
              <div style={scoreDescStyle}>{scoreMeta.desc}</div>
            </div>

            <div style={scoreSideCardStyle}>
              <p style={warningTextStyle}>{t("paywallWarning", { score })}</p>
              <p style={hintTextStyle}>{summary || t("defaultSummaryHint")}</p>

              {showMatchScore ? (
                <div style={{ marginTop: "14px", fontWeight: 700, color: "#92400e" }}>
                  {t("jobMatchScore")}：{matchScore}%
                </div>
              ) : null}

              {applicationAdvice ? (
                <div
                  style={{
                    marginTop: "14px",
                    background: "#ffffff",
                    border: "1px solid #fed7aa",
                    borderRadius: "12px",
                    padding: "12px 14px",
                  }}
                >
                  <div style={{ fontWeight: 700, color: "#9a3412", marginBottom: "6px" }}>
                    {t("applicationAdviceTitle")}
                  </div>
                  <div style={{ fontSize: "14px", color: "#6b7280", lineHeight: 1.6 }}>
                    {applicationAdvice}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {(keywordGapAnalysis.matchedKeywords.length > 0 ||
          keywordGapAnalysis.weakKeywords.length > 0 ||
          keywordGapAnalysis.missingKeywords.length > 0) && (
          <div style={sectionStyle}>
            <h2 style={{ marginTop: 0, marginBottom: "8px", fontSize: "30px", fontWeight: 800 }}>
              {t("keywordGapTitle")}
            </h2>
            <p style={{ ...smallMutedStyle, marginTop: 0, marginBottom: "14px" }}>
              {t("keywordGapDesc")}
            </p>

            <div style={keywordGridStyle}>
              <div style={keywordCardStyle}>
                <div style={{ fontWeight: 700 }}>{t("matchedKeywordsTitle")}</div>
                <div style={tagWrapStyle}>
                  {keywordGapAnalysis.matchedKeywords.map((item, index) => (
                    <span key={`matched-${index}`} style={tagStyle("matched")}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div style={keywordCardStyle}>
                <div style={{ fontWeight: 700 }}>{t("weakKeywordsTitle")}</div>
                <div style={tagWrapStyle}>
                  {keywordGapAnalysis.weakKeywords.map((item, index) => (
                    <span key={`weak-${index}`} style={tagStyle("weak")}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div style={keywordCardStyle}>
                <div style={{ fontWeight: 700 }}>{t("missingKeywordsTitle")}</div>
                <div style={tagWrapStyle}>
                  {keywordGapAnalysis.missingKeywords.map((item, index) => (
                    <span key={`missing-${index}`} style={tagStyle("missing")}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {keywordGapAnalysis.gapSuggestions.length > 0 && (
              <div style={{ marginTop: "18px" }}>
                <div style={{ fontWeight: 700, marginBottom: "10px" }}>
                  {t("gapSuggestionsTitle")}
                </div>
                <ul style={{ margin: 0, paddingLeft: "20px", lineHeight: 1.9, fontSize: "14px" }}>
                  {keywordGapAnalysis.gapSuggestions.map((item, index) => (
                    <li key={`gap-suggestion-${index}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {beforeAfterHighlights.length > 0 && (
          <div style={sectionStyle}>
            <h2 style={{ marginTop: 0, marginBottom: "8px", fontSize: "30px", fontWeight: 800 }}>
              {t("beforeAfterTitle")}
            </h2>
            <p style={{ ...smallMutedStyle, marginTop: 0, marginBottom: "14px" }}>
              {t("beforeAfterDesc")}
            </p>

            <div style={highlightsGridStyle}>
              {beforeAfterHighlights.map((item, index) => (
                <div key={`highlight-${index}`} style={highlightItemStyle}>
                  <div style={badgeBeforeStyle}>{t("beforeLabel")}</div>
                  <div style={{ marginBottom: "12px", lineHeight: 1.7 }}>{item.before || "-"}</div>

                  <div style={badgeAfterStyle}>{t("afterLabel")}</div>
                  <div style={{ lineHeight: 1.7 }}>{item.after || "-"}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={compareGridStyle}>
          <div style={compareCardStyle}>
            <h2 style={compareHeaderStyle}>{t("originalResumeTitle")}</h2>
            <p style={compareSubStyle}>{t("originalResumeDesc")}</p>
            <label style={labelStyle}>{t("resumeLabel")}</label>
            <textarea
              value={resume}
              onChange={(e) => setResume(e.target.value)}
              placeholder={t("resumePlaceholder")}
              style={textareaStyle}
            />
          </div>

          <div style={compareCardStyle}>
            <h2 style={compareHeaderStyle}>{t("optimizedCompareTitle")}</h2>
            <p style={compareSubStyle}>{t("optimizedCompareDesc")}</p>

            {optimizedResume ? (
              isPro ? (
                <>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: "10px",
                      marginBottom: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <button type="button" onClick={handleCopyOptimizedResume} style={copyButtonStyle}>
                      {t("copyButton")}
                    </button>
                    <button type="button" onClick={handleExportPDF} style={copyButtonStyle}>
                      {t("exportPdfButton")}
                    </button>
                    <button type="button" onClick={handleExportDOCX} style={copyButtonStyle}>
                      {t("exportDocxButton")}
                    </button>
                  </div>

                  <div ref={resumeRef}>
                    <ResumeTemplatePreview data={parsedResumePreview} />
                  </div>
                </>
              ) : (
                <>
                  <ResumeTemplatePreview data={parsedResumePreview} previewMode />
                  <div style={paywallBoxStyle}>
                    <p style={warningTextStyle}>{t("unlockResumeTitle")}</p>
                    <p style={hintTextStyle}>{t("unlockResumeDesc")}</p>
                    <button type="button" onClick={handleUnlock} style={unlockButtonStyle}>
                      {t("unlockButton")}
                    </button>
                  </div>
                </>
              )
            ) : (
              <p style={{ color: "#6b7280", fontSize: "14px", lineHeight: 1.7 }}>
                {t("optimizedEmptyHint")}
              </p>
            )}
          </div>
        </div>

        {problems.length > 0 && (
          <div style={sectionStyle}>
            <h2 style={{ marginTop: 0, marginBottom: "8px", fontSize: "30px", fontWeight: 800 }}>
              {t("problemsTitle")}
            </h2>
            <p style={{ ...smallMutedStyle, marginTop: 0, marginBottom: "14px" }}>
              {t("problemsDesc")}
            </p>

            <div style={diagnosticsGridStyle}>
              {problems.map((item, index) => (
                <div key={`problem-${index}`} style={diagnosticItemStyle}>
                  <div style={diagnosticTitleStyle}>
                    {item.title || t("problemCardTitle", { index: index + 1 })}
                  </div>

                  {item.evidence ? (
                    <div
                      style={{
                        fontSize: "13px",
                        color: "#92400e",
                        background: "#fef3c7",
                        borderRadius: "10px",
                        padding: "8px 10px",
                        marginBottom: "10px",
                        lineHeight: 1.6,
                      }}
                    >
                      {t("evidenceLabel")}：{item.evidence}
                    </div>
                  ) : null}

                  <div style={smallMutedStyle}>{item.reason || "-"}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {suggestions.length > 0 && (
          <div style={sectionStyle}>
            <h2 style={{ marginTop: 0, marginBottom: "8px", fontSize: "30px", fontWeight: 800 }}>
              {t("suggestionsTitle")}
            </h2>
            <p style={{ ...smallMutedStyle, marginTop: 0, marginBottom: "14px" }}>
              {t("suggestionsDesc")}
            </p>

            {isPro ? (
              <ul style={{ margin: 0, paddingLeft: "20px", lineHeight: 1.9, fontSize: "14px" }}>
                {suggestions.map((item, index) => (
                  <li key={`suggestion-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <>
                <ul style={{ margin: 0, paddingLeft: "20px", lineHeight: 1.9, fontSize: "14px" }}>
                  {previewSuggestions.map((item, index) => (
                    <li key={`suggestion-preview-${index}`}>{item}</li>
                  ))}
                </ul>

                <div style={paywallBoxStyle}>
                  <p style={warningTextStyle}>{t("unlockSuggestionsTitle")}</p>
                  <p style={hintTextStyle}>{t("unlockSuggestionsDesc")}</p>
                  <button type="button" onClick={handleUnlock} style={unlockButtonStyle}>
                    {t("unlockButton")}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {revisionNotes ? (
          <div style={sectionStyle}>
            <h2 style={{ marginTop: 0, marginBottom: "8px", fontSize: "30px", fontWeight: 800 }}>
              {t("notesTitle")}
            </h2>
            <p style={{ ...smallMutedStyle, marginTop: 0, marginBottom: "14px" }}>
              {t("notesDesc")}
            </p>

            {isPro ? (
              <div
                style={{
                  background: "#ffffff",
                  border: "1px solid #e5e7eb",
                  borderRadius: "14px",
                  padding: "16px",
                  lineHeight: 1.8,
                  fontSize: "14px",
                  whiteSpace: "pre-wrap",
                }}
              >
                {revisionNotes}
              </div>
            ) : (
              <>
                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e5e7eb",
                    borderRadius: "14px",
                    padding: "16px",
                    lineHeight: 1.8,
                    fontSize: "14px",
                    whiteSpace: "pre-wrap",
                    maxHeight: "180px",
                    overflow: "hidden",
                  }}
                >
                  {previewRevisionNotes}
                </div>

                <div style={paywallBoxStyle}>
                  <p style={warningTextStyle}>{t("unlockNotesTitle")}</p>
                  <p style={hintTextStyle}>{t("unlockNotesDesc")}</p>
                  <button type="button" onClick={handleUnlock} style={unlockButtonStyle}>
                    {t("unlockButton")}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}

        {historyList.length > 0 && (
          <div style={sectionStyle}>
            <h2 style={{ marginTop: 0, marginBottom: "8px", fontSize: "30px", fontWeight: 800 }}>
              {t("historyTitle")}
            </h2>
            <p style={{ ...smallMutedStyle, marginTop: 0, marginBottom: "14px" }}>
              {t("historyDesc")}
            </p>

            <div style={{ display: "grid", gap: "12px" }}>
              {historyList.map((item) => (
                <div
                  key={item.id}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e5e7eb",
                    borderRadius: "14px",
                    padding: "14px",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ flex: 1, minWidth: "280px" }}>
                    <div style={{ fontWeight: 700, marginBottom: "6px" }}>
                      {item.targetJob || t("historyNoTargetJob")}
                    </div>
                    <div style={{ fontSize: "13px", color: "#6b7280", marginBottom: "6px" }}>
                      {t("historyVersion")}：{item.resumeVersion || "general"}
                    </div>
                    <div style={{ fontSize: "13px", color: "#6b7280", marginBottom: "6px" }}>
                      {t("historyScore")}：{item.score ?? "-"} / 100
                    </div>
                    <div style={{ fontSize: "13px", color: "#6b7280" }}>
                      {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "10px" }}>
                    <button type="button" onClick={() => handleRestoreHistory(item)} style={copyButtonStyle}>
                      {t("historyRestore")}
                    </button>
                    <button type="button" onClick={() => handleDeleteHistory(item.id)} style={copyButtonStyle}>
                      {t("historyDelete")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}