import { jsPDF } from "jspdf";
import { clinicalFields } from "@/lib/clinical-fields";
import type { SubmissionState } from "./actions";

const labels = new Map<string, string>([
  ...clinicalFields.map(({ name, label }) => [name, label] as const),
  ["patient_name", "ชื่อ–นามสกุลผู้ป่วย"],
  ["patient_age", "อายุ (ปี)"],
  ["contact_phone", "เบอร์โทรติดต่อ"],
  ["contact_name", "ชื่อผู้ติดต่อ"],
  ["symptoms", "อาการสำคัญและประวัติ"],
  ["incident_at", "วันและเวลาเกิดเหตุ (เวลาไทย)"],
  ["expected_at", "วันและเวลาที่คาดว่าจะถึง (เวลาไทย)"],
]);

const sections = [
  ["เหตุผลที่ส่งต่อ", ["reason"]],
  ["ข้อมูลการส่งต่อ", ["sender", "referral_date", "destination"]],
  ["ข้อมูลผู้ป่วย", ["patient_name", "patient_hn", "patient_age", "patient_sex", "contact_phone", "contact_name"]],
  ["ข้อมูลทางคลินิก", ["drug_allergies", "symptoms", "findings", "diagnosis", "treatment", "incident_at", "expected_at"]],
  ["แพทย์ผู้ส่ง", ["doctor_name", "doctor_license"]],
] as const;

function wrap(context: CanvasRenderingContext2D, value: string, width: number) {
  const words = new Intl.Segmenter("th", { granularity: "word" });
  const characters = new Intl.Segmenter("th", { granularity: "grapheme" });
  const lines: string[] = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let line = "";
    for (const { segment } of words.segment(paragraph)) {
      if (context.measureText(segment).width > width) {
        for (const { segment: character } of characters.segment(segment)) {
          if (line && context.measureText(line + character).width > width) {
            lines.push(line.trimEnd());
            line = "";
          }
          line += character;
        }
      } else {
        if (line && context.measureText(line + segment).width > width) {
          lines.push(line.trimEnd());
          line = "";
        }
        if (line || segment.trim()) line += segment;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

// The page already ships Noto Sans Thai; system fonts such as Tahoma are missing on Android, Linux and some iPhones.
const fontFamily = '"Noto Sans Thai Variable", Tahoma, "Leelawadee UI", sans-serif';
const fontSample = "ใบส่งต่อผู้ป่วย RF-0123456789 ABCabc";

export async function saveReferralPdf(reference: string, values: NonNullable<SubmissionState["values"]>) {
  await Promise.all([
    document.fonts.load(`27px ${fontFamily}`, fontSample),
    document.fonts.load(`bold 27px ${fontFamily}`, fontSample),
  ]).catch(() => undefined);
  await document.fonts.ready;
  const pdf = new jsPDF({ format: "a4", compress: true });
  pdf.setProperties({ title: "ใบส่งต่อผู้ป่วย " + reference });
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const drawingContext = canvas.getContext("2d");
  if (!drawingContext) throw new Error("Canvas unavailable");
  const context = drawingContext;

  const margin = 76;
  const width = canvas.width - margin * 2;
  const bodyFont = `27px ${fontFamily}`;
  let y = 0;
  let page = 1;

  function line(value: string, font: string, color: string) {
    context.font = font;
    context.fillStyle = color;
    context.fillText(value, margin, y);
  }

  function startPage() {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.textBaseline = "top";
    y = margin;
    line("ใบส่งต่อผู้ป่วย", `bold 46px ${fontFamily}`, "#143a46");
    y += 64;
    line("เลขอ้างอิง " + reference, bodyFont, "#374151");
    y += 64;
  }

  function finishPage() {
    y = canvas.height - margin;
    line("หน้า " + page, bodyFont, "#374151");
    pdf.addImage(canvas, "PNG", 0, 0, 210, 297, undefined, "FAST");
  }

  function ensureSpace(height: number) {
    if (y + height <= canvas.height - margin - 56) return;
    finishPage();
    pdf.addPage();
    page++;
    startPage();
  }

  startPage();
  for (const [title, keys] of sections) {
    ensureSpace(132);
    line(title, `bold 33px ${fontFamily}`, "#143a46");
    y += 50;
    for (const key of keys) {
      ensureSpace(84);
      line(labels.get(key)!, `bold 27px ${fontFamily}`, "#111827");
      y += 40;
      context.font = bodyFont;
      const value = values[key] || "ไม่ได้ระบุ";
      const display = key.endsWith("_at") ? value.replace("T", " ") : value;
      for (const text of wrap(context, display, width)) {
        ensureSpace(40);
        line(text, bodyFont, "#26343d");
        y += 40;
      }
      y += 13;
    }
    y += 16;
  }
  finishPage();
  pdf.save(reference.replace(/[^A-Za-z0-9-]/g, "") + ".pdf");
}
