import { ResearchWorkflow, type WorkflowStage } from "../workflow/index.js";
import { apiSearchRunner } from "../search/api-search.js";
import type { ResearchWorkflowResult } from "../workflow/research-workflow.js";
import { sanitizeReportMarkdown } from "../utils/report-display.js";

const topicEl = document.getElementById("topic") as HTMLTextAreaElement;
const runBtn = document.getElementById("run-btn") as HTMLButtonElement;
const floatBg = document.getElementById("float-bg") as HTMLDivElement;
const statusPanel = document.getElementById("status-panel") as HTMLElement;
const statusText = document.getElementById("status-text") as HTMLParagraphElement;
const stepsEl = document.getElementById("steps") as HTMLUListElement;
const resultsEl = document.getElementById("results") as HTMLElement;
const errorPanel = document.getElementById("error-panel") as HTMLElement;
const errorText = document.getElementById("error-text") as HTMLParagraphElement;
const reportBody = document.getElementById("report-body") as HTMLElement;
const sourcesList = document.getElementById("sources-list") as HTMLUListElement;

const VISIBLE_STEPS: WorkflowStage[] = [
  "scraping",
  "fact_checking",
  "writing",
  "done",
];

const STAGE_LABELS: Record<WorkflowStage, string> = {
  loading_model: "Preparing",
  scraping: "Searching sources",
  fact_checking: "Fact-checking",
  writing: "Writing report",
  done: "Complete",
  error: "Error",
};

const workflow = new ResearchWorkflow({
  scraper: {
    searchRunner: apiSearchRunner,
    maxQueries: 2,
    maxResultsPerQuery: 4,
    planQueries: false,
  },
  factChecker: { maxClaims: 6 },
});

const FLOAT_COUNT = 28;

startFloating();

runBtn.addEventListener("click", () => void runResearch());

document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab ?? "report"));
});

async function runResearch(): Promise<void> {
  const topic = topicEl.value.trim();
  if (!topic) {
    showError("Please enter a research topic.");
    return;
  }

  setRunning(true);
  hideError();
  resultsEl.classList.add("hidden");
  statusPanel.classList.remove("hidden");
  stepsEl.innerHTML = "";
  statusText.textContent = "Starting…";
  if (!floatBg.classList.contains("active")) startFloating();

  try {
    const result = await workflow.run(topic, {
      onStage: ({ stage, message }) => {
        if (stage === "loading_model") {
          statusText.textContent = "Preparing research engine…";
          return;
        }
        statusText.textContent = message;
        if (stage !== "error") renderSteps(stage);
      },
    });

    stopFloating();
    renderResults(result);
    resultsEl.classList.remove("hidden");
  } catch (err) {
    showError(err instanceof Error ? err.message : "Research failed.");
  } finally {
    setRunning(false);
  }
}

function startFloating(): void {
  floatBg.innerHTML = "";
  floatBg.classList.add("active");
  for (let i = 0; i < FLOAT_COUNT; i++) {
    const q = document.createElement("span");
    q.className = "float-q";
    q.textContent = "?";
    q.style.left = `${Math.random() * 100}%`;
    q.style.fontSize = `${1.1 + Math.random() * 1.4}rem`;
    q.style.animationDuration = `${12 + Math.random() * 14}s`;
    q.style.animationDelay = `${Math.random() * 8}s`;
    floatBg.appendChild(q);
  }
}

function stopFloating(): void {
  floatBg.classList.remove("active");
  floatBg.innerHTML = "";
}

function renderSteps(active: WorkflowStage): void {
  stepsEl.innerHTML = "";
  for (const stage of VISIBLE_STEPS) {
    if (stage === "done" && active !== "done") continue;
    const li = document.createElement("li");
    li.textContent = STAGE_LABELS[stage];
    if (stage === active) li.classList.add("active");
    else if (
      VISIBLE_STEPS.indexOf(stage) < VISIBLE_STEPS.indexOf(active) ||
      active === "done"
    ) {
      li.classList.add("done");
    }
    stepsEl.appendChild(li);
  }
}

const REPORT_DISCLAIMER =
  "This document is a brief summary for initial research only.";

function renderResults(result: ResearchWorkflowResult): void {
  const md = sanitizeReportMarkdown(result.report.toMarkdown());
  reportBody.innerHTML =
    markdownToHtml(md) +
    `<p class="report-disclaimer">${escapeHtml(REPORT_DISCLAIMER)}</p>`;

  sourcesList.innerHTML = "";
  for (const s of result.sources) {
    const li = document.createElement("li");
    li.innerHTML = `<a href="${escapeAttr(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a><p class="source-snippet">${escapeHtml(s.snippet)}</p>`;
    sourcesList.appendChild(li);
  }
}

function switchTab(name: string): void {
  document.querySelectorAll(".tab").forEach((t) => {
    const el = t as HTMLButtonElement;
    const on = el.dataset.tab === name;
    el.classList.toggle("active", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${name}`);
  });
}

function setRunning(running: boolean): void {
  runBtn.disabled = running;
  topicEl.disabled = running;
}

function showError(msg: string): void {
  errorPanel.classList.remove("hidden");
  errorText.textContent = msg;
}

function hideError(): void {
  errorPanel.classList.add("hidden");
}

function markdownToHtml(md: string): string {
  const lines = md.split("\n");
  const parts: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      parts.push("</ul>");
      inList = false;
    }
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      closeList();
      continue;
    }
    if (t.startsWith("# ")) {
      closeList();
      parts.push(`<h1>${inlineFormat(t.slice(2))}</h1>`);
    } else if (t.startsWith("## ")) {
      closeList();
      parts.push(`<h2>${inlineFormat(t.slice(3))}</h2>`);
    } else if (t.startsWith("- ")) {
      if (!inList) {
        parts.push("<ul>");
        inList = true;
      }
      parts.push(`<li>${inlineFormat(t.slice(2))}</li>`);
    } else {
      closeList();
      parts.push(`<p>${inlineFormat(t)}</p>`);
    }
  }
  closeList();
  return parts.join("\n");
}

function inlineFormat(text: string): string {
  let s = escapeHtml(text);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener">$1</a>'
  );
  return s;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replaceAll('"', "&quot;");
}
