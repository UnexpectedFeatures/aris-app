/* global console, process */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const root = args.find((a) => !a.startsWith("--")) ?? ".";

const FILES = {
  submit: "src/pages/Professor/Submit.tsx",
  dtr: "src/pages/Professor/DtrSubmitPage.tsx",
  arHeader: "src/components/ArFormatHeader.tsx",
  dtrHeader: "src/components/DtrFormatHeader.tsx",
  arPreview: "src/components/ArPreviewModal.tsx",
  dtrPreview: "src/components/DtrPreviewModal.tsx",
};

const problems = [];
const text = {};

for (const [key, rel] of Object.entries(FILES)) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    problems.push(`Missing file: ${rel}`);
    continue;
  }
  text[key] = fs.readFileSync(full, "utf8");
}
if (problems.length) finish();

if (text.submit.includes("@/components/SubmitUi")) {
  console.log("Submit.tsx already imports SubmitUi. Nothing to do.");
  process.exit(0);
}
if (!fs.existsSync(path.join(root, "src/components/SubmitUi.tsx"))) {
  console.error("Copy SubmitUi.tsx to src/components/ first, then run this again.");
  process.exit(1);
}

/* helpers */
function replaceExact(file, from, to, { all = false, label = from.slice(0, 60) } = {}) {
  const count = text[file].split(from).length - 1;
  if (count === 0 || (!all && count !== 1)) {
    problems.push(`${FILES[file]}: expected ${all ? "at least one" : "exactly one"} match for: ${label} (found ${count})`);
    return;
  }
  text[file] = text[file].split(from).join(to);
}

function replaceRegex(file, re, to, label) {
  if (!re.test(text[file])) {
    problems.push(`${FILES[file]}: could not find ${label}`);
    return;
  }
  text[file] = text[file].replace(re, () => to);
}

/* 1. Submit.tsx: structure */
// 1a. imports
replaceExact(
  "submit",
  'import { PageTitle } from "@/components/ui";',
  [
    'import { Loader2, Pencil, Send } from "lucide-react";',
    "import {",
    "  FieldLabel,",
    "  SectionCard,",
    "  SectionHeader,",
    "  SubmitPageHeader,",
    "  StickyActionBar,",
    "  actionBtn,",
    "  inputCls,",
    "  inputStyle,",
    '} from "@/components/SubmitUi";',
  ].join("\n"),
  { label: 'import { PageTitle } from "@/components/ui";' },
);

// remove the local FieldLabel / SectionCard / SectionHeader / inputCls / inputStyle
{
  const start = text.submit.search(/\/\* ─── Shared Label[^\n]*\n/);
  const endMarker = "export function parseTablesToCourseBlocks(";
  const end = text.submit.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) {
    problems.push("Submit.tsx: could not find the local helper block (Shared Label ... parseTablesToCourseBlocks).");
  } else {
    text.submit = text.submit.slice(0, start) + text.submit.slice(end);
  }
}

// page title -> dark hero header with AR | DTR switcher
replaceRegex(
  "submit",
  /<PageTitle[\s\S]*?\n {6}\/>/,
  [
    "<SubmitPageHeader",
    '        kind="AR"',
    "        showSwitcher={!isRevision}",
    '        title={isRevision ? "Revise & Resubmit Record" : "Submit Record"}',
    "        subtitle={",
    "          isRevision",
    '            ? "Make corrections to submission " + revisionRef + " and resubmit for re-evaluation."',
    '            : "File an Accomplishment Report (AR) for the current cycle."',
    "        }",
    "      />",
  ].join("\n"),
  "the <PageTitle ... /> element",
);

// fixed footer -> sticky action bar
{
  const startMarker = "      {/* ── STICKY FOOTER ── */}";
  const endMarker = "\n      {fieldsAction && (";
  const start = text.submit.indexOf(startMarker);
  const end = text.submit.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) {
    problems.push("Submit.tsx: could not find the sticky footer block.");
  } else {
    const footer = [
      "      {/* ── ACTION BAR ── */}",
      "      <StickyActionBar",
      '        tone={isRevision ? "danger" : "brand"}',
      '        status={isRevision ? "Revision mode: " + revisionRef : "Review your report before submitting"}',
      "      >",
      "        <button",
      '          type="button"',
      "          disabled={isExporting || fieldsLoading}",
      '          onClick={() => void requestFields("preview")}',
      "          className={actionBtn.ghost}",
      "        >",
      "          Preview and Export",
      "        </button>",
      "        <button",
      '          type="button"',
      '          onClick={() => navigate("/prof")}',
      "          className={actionBtn.ghost}",
      "        >",
      "          Cancel",
      "        </button>",
      "        <button",
      '          type="submit"',
      '          form="submit-form"',
      "          disabled={",
      "            isSubmitting || courses.length === 0 || selectedPeriodSubmitted",
      "          }",
      "          className={isRevision ? actionBtn.danger : actionBtn.primary}",
      "        >",
      "          {isSubmitting ? (",
      "            <>",
      '              <Loader2 className="h-4 w-4 animate-spin" />',
      "              Submitting…",
      "            </>",
      "          ) : isRevision ? (",
      "            <>",
      '              <Pencil className="h-4 w-4" />',
      "              Resubmit with Changes",
      "            </>",
      "          ) : (",
      "            <>",
      '              <Send className="h-4 w-4" />',
      "              Submit Accomplishment Report",
      "            </>",
      "          )}",
      "        </button>",
      "      </StickyActionBar>",
    ].join("\n");
    text.submit = text.submit.slice(0, start) + footer + text.submit.slice(end);
  }
}

// page padding and fonts
replaceExact("submit", '<div className="pb-32 max-w-[1180px] mx-auto">', '<div className="pb-6 max-w-[1180px] mx-auto">');
replaceExact("submit", "\"'Inter', system-ui, sans-serif\"", '"inherit"', { all: true, label: "Inter font-family" });

// course tables: soften the black borders, rounder course cards
replaceExact("submit", 'border: "1.5px solid #111c14"', 'border: "1px solid #d7e0d9"', { all: true, label: "1.5px table border" });
replaceExact("submit", 'border: "1px solid #111c14"', 'border: "1px solid #e4eae6"', { all: true, label: "1px table border" });
replaceExact("submit", "bg-white rounded-2xl border p-6 transition-all", "bg-white rounded-3xl border p-6 transition-all");

/* dtr submit page */
replaceExact(
  "dtr",
  'import { PageTitle, dtrTable } from "@/components/ui";',
  [
    'import { Loader2, Send } from "lucide-react";',
    'import { dtrTable } from "@/components/ui";',
    'import { SubmitPageHeader, StickyActionBar, actionBtn } from "@/components/SubmitUi";',
  ].join("\n"),
  { label: 'import { PageTitle, dtrTable } from "@/components/ui";' },
);

replaceRegex(
  "dtr",
  /<PageTitle[\s\S]*?\n {6}\/>/,
  [
    "<SubmitPageHeader",
    '        kind="DTR"',
    '        title="Submit DTR"',
    '        subtitle="Review your biometric transactions for a semi-monthly period."',
    "      />",
  ].join("\n"),
  "the <PageTitle ... /> element",
);

replaceRegex(
  "dtr",
  / {6}<footer\n {8}className="fixed bottom-0 left-0 right-0 z-30[\s\S]*?<\/footer>/,
  [
    "      <StickyActionBar status=\"Review your records before submitting\">",
    "        <button",
    '          type="button"',
    "          disabled={!canExport || isPreparing || isExporting}",
    "          onClick={() => void handlePreview()}",
    "          className={actionBtn.ghost}",
    "        >",
    '          {isPreparing ? "Preparing…" : "Preview"}',
    "        </button>",
    '        {(["docx", "pdf"] as const).map((kind) => (',
    "          <button",
    "            key={kind}",
    '            type="button"',
    "            disabled={!canExport || isPreparing || isExporting}",
    "            onClick={() => void handleExport(kind)}",
    '            className={actionBtn.outline + " uppercase"}',
    "          >",
    '            {isExporting ? "Exporting…" : "Export " + kind}',
    "          </button>",
    "        ))}",
    "        <button",
    '          type="button"',
    '          onClick={() => navigate("/prof/submit")}',
    "          className={actionBtn.ghost}",
    "        >",
    "          Cancel",
    "        </button>",
    "        <button",
    '          type="button"',
    "          onClick={() => void handleSubmit()}",
    "          disabled={",
    "            !loaded ||",
    "            loading ||",
    "            isSubmitting ||",
    "            !!error ||",
    "            records.length === 0",
    "          }",
    "          className={actionBtn.primary}",
    "        >",
    "          {isSubmitting ? (",
    "            <>",
    '              <Loader2 className="h-4 w-4 animate-spin" />',
    "              Submitting…",
    "            </>",
    "          ) : (",
    "            <>",
    '              <Send className="h-4 w-4" />',
    "              Submit DTR",
    "            </>",
    "          )}",
    "        </button>",
    "      </StickyActionBar>",
  ].join("\n"),
  "the fixed <footer> action bar",
);

replaceExact("dtr", 'className="mx-auto max-w-[1180px] px-4 pb-32 sm:px-6"', 'className="mx-auto max-w-[1180px] pb-6"');
replaceExact("dtr", "\"'Inter', system-ui, sans-serif\"", '"inherit"', { all: true, label: "Inter font-family" });
replaceExact(
  "dtr",
  "rounded-2xl border border-[#e8eeea] bg-white p-5 shadow-sm",
  "rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(16,32,20,0.05)]",
  { all: true, label: "DTR card classes" },
);
replaceExact(
  "dtr",
  "outline-none focus:border-[#009668]",
  "outline-none focus:border-[#3a7d4e] focus:ring-4 focus:ring-[#3a7d4e]/10",
  { label: "DTR field focus style" },
);

/* Format Headers */
for (const file of ["arHeader", "dtrHeader"]) {
  replaceExact(
    file,
    "mb-5 rounded-2xl border border-[#e8eeea] bg-white shadow-sm",
    "mb-5 rounded-3xl bg-white shadow-[0_1px_2px_rgba(16,32,20,0.05)]",
    { label: "format header card" },
  );
}

/* Pallette */
const palette = [
  ["#009668", "#3a7d4e"],
  ["#00b87a", "#4a9d62"],
  ["#008059", "#2f7043"],
  ["#007a55", "#2f7043"],
  ["#f0faf5", "#eaf4ee"],
  ["#e2f5ec", "#dcebe1"],
  ["#d4f0e4", "#dcebe1"],
  ["#a3d9bc", "#cfe3d6"],
  ["#4b6a55", "#5a6b5e"],
  ["#5abf97", "#7fb893"],
  ["#cad5cc", "#e2e8e4"],
  ["#e8eeea", "#e2e8e4"],
];
for (const key of Object.keys(FILES)) {
  let t = text[key];
  t = t.replace(/linear-gradient\(135deg,\s*#009668 0%,\s*#00b87a 100%\)/g, "#3a7d4e");
  t = t.replace(/linear-gradient\(135deg,\s*#c0392b 0%,\s*#e74c3c 100%\)/g, "#c0392b");
  for (const [from, to] of palette) t = t.split(from).join(to);
  text[key] = t;
}

/* Write */
finish();

function finish() {
  if (problems.length) {
    console.error("\nNothing was written. These anchors were not found:\n");
    for (const p of problems) console.error(" - " + p);
    console.error("\nSend me the file(s) mentioned above and I will adjust the script.");
    process.exit(1);
  }
  if (dryRun) {
    console.log("Dry run OK: every anchor matched. Run again without --dry-run to apply.");
    process.exit(0);
  }
  for (const [key, rel] of Object.entries(FILES)) {
    fs.writeFileSync(path.join(root, rel), text[key], "utf8");
    console.log("updated " + rel);
  }
  console.log("\nDone. Review with `git diff`, then run your app.");
}