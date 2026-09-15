import fs from "node:fs/promises";
import path from "node:path";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const outputDir = "/Users/saadaa/Documents/Product-Lister-for-Shopify/outputs/019fd2f6-bc41-74f3-b54b-372b4f8c53a5";
const inputPath = "/Users/saadaa/Downloads/eUpkaran_Verification_KTPL_Complaint_Format.xlsx";
const outputPath = path.join(outputDir, "eUpkaran_Verification_KTPL_Complaint_Format_Updated.xlsx");
const department = "Department of Neurology (STROKE ICU)";

const assetIds = {
  "Multipara Monitor 1": "75035103",
  "Multipara Monitor 2": "75035223",
  "Multipara Monitor 3": "75035266",
  "Multipara Monitor 4": "75035299",
  "Multipara Monitor 5": "75035332",
  "Multipara Monitor 6": "75035340",
  "Multipara Monitor 7": "75035375",
  "Multipara Monitor 8": "75035800",
  "Multipara Monitor 9": "75035802",
  "Multipara Monitor 10": "75035851",
  "Ventilator 1": "75035089",
  "Ventilator 2": "75035177",
  "Ventilator 3": "75035259",
  "Ventilator 4": "75035306",
  "Ventilator 5": "75035350",
  "Ventilator 6": "75035452",
  "Ventilator 7": "75035457",
  "Ventilator 8": "75035794",
  "Ventilator 9": "75036312",
  "Infusion Syringe Pump 1": "75034766",
  "Infusion Syringe Pump 2": "75035374",
  "Infusion Syringe Pump 3": "75035459",
  "Infusion Syringe Pump 4": "75035716",
  "Infusion Syringe Pump 5": "75035904",
  "Infusion Syringe Pump 6": "75035960",
  "Infusion Syringe Pump 7": "75036154",
  "Infusion Syringe Pump 8": "75036413",
  "Infusion Syringe Pump 9": "75036479",
  "Infusion Syringe Pump 10": "75036770",
  "Motorized Bed 1": "67105026",
  "Motorized Bed 2": "67105027",
  "Motorized Bed 3": "67105028",
  "Motorized Bed 4": "67105029",
  "Motorized Bed 5": "67105030",
  "Motorized Bed 6": "67105031",
  "Motorized Bed 7": "67105032",
  "Motorized Bed 8": "67105033",
  "Motorized Bed 9": "67105034",
  "Motorized Bed 10": "67105035",
  "USG (Carotid) Machine": "75035453",
  "TCD (Transcranial Doppler Machine)": "75035455",
  "ECG Machine": "75035429",
  "Defibrillator Machine": "75035852",
  "Central Monitor System": "67111372",
  "X-Ray (Portable) Machine": "75030001",
  "A.B.G. Machine": "75035173",
  "DVT Pump 1": "75035054",
  "DVT Pump 2": "75035086",
  "DVT Pump 3": "75035049",
  "O2 Concentrator 1": "67031312",
  "O2 Concentrator 2": "67031313",
  "O2 Concentrator 3": "67031314",
  "O2 Concentrator 4": "67031319",
  "Portable Ventilator (Transport)": "67031292",
};

const payloads = await Promise.all([
  "transcribe_03_20.json",
  "transcribe_21_38.json",
  "transcribe_39_56.json",
].map(async (name) => JSON.parse(await fs.readFile(path.join(outputDir, name), "utf8"))));

function equipmentEntries(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload.pages) return payload.pages;
  if (payload.equipment_records) {
    return payload.equipment_records.map((entry) => ({ ...entry, records: entry.rows ?? [] }));
  }
  return [];
}

function displayEquipmentName(entry) {
  const base = String(entry.equipment_name ?? "").trim();
  const number = entry.equipment_number == null ? "" : String(entry.equipment_number).trim();
  return number && !base.endsWith(` ${number}`) ? `${base} ${number}` : base;
}

function parseSingleDate(raw) {
  const match = String(raw).trim().match(/^(\d{1,2})\D+(\d{1,2})\D+(\d{2,4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = Number(match[3]);
  if (year < 100) year += 2000;
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function normalizeDateText(equipment, raw) {
  if (equipment === "Infusion Syringe Pump 1" && raw === "4/2/25") return "4/2/26";
  return raw;
}

function parseDateSpan(equipment, value) {
  const raw = normalizeDateText(equipment, String(value ?? "").trim());
  if (!raw) return { complaint: null, attended: null };
  const parts = raw.split(/\s+\/\s+/).filter(Boolean);
  const parsed = parts.map(parseSingleDate).filter(Boolean).sort((a, b) => a - b);
  if (parsed.length >= 2) return { complaint: parsed[0], attended: parsed.at(-1) };
  if (parsed.length === 1) return { complaint: parsed[0], attended: parsed[0] };
  return { complaint: raw, attended: raw };
}

function visitorText(record) {
  return [...new Set([record.visitor_name, record.visitor_details].filter(Boolean).map((value) => String(value).trim()))].join("; ");
}

function statusFromResolution(value) {
  const text = String(value ?? "").toLowerCase();
  if (!text) return "Pending";
  if (/not available|not in working condition|sent to service cent(?:re|er)|provided standby|battery backup zero|need to change|replacement attempted|consumable.*required/.test(text)) return "Pending";
  if (/now.*working|working properly|working ok|working good|working fine|resolved|repaired|replaced|reset|solved|closed|machine ok|unit is working now|calibration done|replace new/.test(text)) return "Repaired";
  if (/faulty\s*$|required\s*$|not delivered\s*$|not monitoring\s*$|not working\s*$/.test(text)) return "Pending";
  return "Repaired";
}

function remarksText(record) {
  const resolution = String(record.resolution_remarks ?? "").trim();
  const visitor = visitorText(record);
  return [resolution, visitor ? `Attended by: ${visitor}` : ""].filter(Boolean).join(" | ");
}

const complaints = [];
for (const payload of payloads) {
  for (const entry of equipmentEntries(payload)) {
    const equipment = displayEquipmentName(entry);
    let openComplaint = null;
    for (const record of entry.records ?? []) {
      const type = String(record.service_type ?? "").toLowerCase();
      const isBreakdown = type.includes("break");
      const isClosedOnly = type.includes("closed") && !isBreakdown;
      const problem = String(record.problem ?? "").trim();
      const resolution = String(record.resolution_remarks ?? "").trim();
      const dates = parseDateSpan(equipment, record.service_date);

      if (isClosedOnly) {
        if (openComplaint) {
          openComplaint.attended = dates.attended;
          openComplaint.status = "Repaired";
          openComplaint.remarks = [openComplaint.remarks, remarksText(record)].filter(Boolean).join(" | Follow-up: ");
          openComplaint = null;
        }
        continue;
      }
      if (!isBreakdown) continue;

      const followUp = openComplaint && (
        !problem || problem === "-" || /stand\s*by/i.test(problem) || /^unit is working now/i.test(resolution)
      );
      if (followUp) {
        const followUpStatus = statusFromResolution(resolution);
        openComplaint.remarks = [openComplaint.remarks, remarksText(record)].filter(Boolean).join(" | Follow-up: ");
        if (followUpStatus === "Repaired") {
          openComplaint.attended = dates.attended;
          openComplaint.status = "Repaired";
          openComplaint = null;
        }
        continue;
      }

      const status = statusFromResolution(resolution);
      const complaint = {
        department,
        equipment,
        assetId: assetIds[equipment] ?? String(entry.ktpl_asset_code ?? "").trim(),
        complaintDate: dates.complaint,
        complaintNumber: record.complaint_number == null ? "" : String(record.complaint_number),
        nature: problem || "Breakdown",
        attended: status === "Repaired" ? dates.attended : null,
        status,
        remarks: remarksText(record),
      };
      complaints.push(complaint);
      openComplaint = status === "Pending" ? complaint : null;
    }
  }
}

const input = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(input);
const sheet = workbook.worksheets.getItem("KTPL Complaint Log");
const firstDataRow = 9;
const lastDataRow = firstDataRow + complaints.length - 1;
const legendStartRow = lastDataRow + 2;
const legendEndRow = legendStartRow + 3;

sheet.getRange(`A${legendStartRow}:K${legendEndRow}`).copyFrom(sheet.getRange("A36:K39"), "all");
for (let row = firstDataRow; row <= lastDataRow; row += 1) {
  sheet.getRange(`A${row}:K${row}`).copyFrom(sheet.getRange("A11:K11"), "all");
}

sheet.getRange(`A${firstDataRow}:K${lastDataRow}`).values = complaints.map((complaint, index) => [
  index + 1,
  complaint.department,
  complaint.equipment,
  complaint.assetId,
  complaint.complaintDate,
  complaint.complaintNumber,
  complaint.nature,
  complaint.attended,
  complaint.status,
  null,
  complaint.remarks,
]);
sheet.getRange(`J${firstDataRow}`).formulas = [[`=IF(AND(ISNUMBER(H${firstDataRow}),ISNUMBER(E${firstDataRow})),H${firstDataRow}-E${firstDataRow},"")`]];
sheet.getRange(`J${firstDataRow}:J${lastDataRow}`).fillDown();
const dataRange = sheet.getRange(`A${firstDataRow}:K${lastDataRow}`);
dataRange.format = {
  borders: { preset: "all", style: "thin", color: "#BFBFBF" },
  font: { bold: false, color: "#000000", fontSize: 10, typeface: "Arial" },
  verticalAlignment: "center",
  wrapText: true,
};
sheet.getRange(`A${firstDataRow}:A${lastDataRow}`).format.horizontalAlignment = "center";
sheet.getRange(`B${firstDataRow}:C${lastDataRow}`).format.horizontalAlignment = "left";
sheet.getRange(`D${firstDataRow}:J${lastDataRow}`).format.horizontalAlignment = "center";
sheet.getRange(`K${firstDataRow}:K${lastDataRow}`).format.horizontalAlignment = "left";
sheet.getRange(`E${firstDataRow}:E${lastDataRow}`).format.numberFormat = "m/d/yy";
sheet.getRange(`H${firstDataRow}:H${lastDataRow}`).format.numberFormat = "m/d/yy";
sheet.getRange(`J${firstDataRow}:J${lastDataRow}`).format.numberFormat = "0";
dataRange.format.autofitRows();

const summarySheet = workbook.worksheets.getItem("Consolidated Summary");
const summaryFirstRow = 7;
const summaryLastRow = 26;
const departments = [...new Set(complaints.map((row) => row.department).filter(Boolean))].sort();
const expectedRepaired = complaints.filter((row) => row.status === "Repaired").length;
const expectedPending = complaints.filter((row) => row.status === "Pending").length;
if (departments.length > summaryLastRow - summaryFirstRow + 1) throw new Error("Consolidated Summary has insufficient department rows");
if (complaints.length !== expectedRepaired + expectedPending) throw new Error("Complaint status totals do not reconcile");

summarySheet.getRange(`A${summaryFirstRow}:G${summaryLastRow}`).clear({ applyTo: "contents" });
summarySheet.getRange(`A${summaryFirstRow}:B${summaryFirstRow + departments.length - 1}`).values = departments.map((name, index) => [index + 1, name]);
summarySheet.getRange(`C${summaryFirstRow}:G${summaryFirstRow + departments.length - 1}`).formulas = departments.map((_, index) => {
  const row = summaryFirstRow + index;
  return [
    `=IF(B${row}="","",IFERROR(INDEX('Verification Status'!$K$9:$K$28,MATCH(B${row},'Verification Status'!$B$9:$B$28,0)),"Not listed"))`,
    `=IF(B${row}="","",COUNTIF('KTPL Complaint Log'!$B$9:$B$1000,B${row}))`,
    `=IF(B${row}="","",COUNTIFS('KTPL Complaint Log'!$B$9:$B$1000,B${row},'KTPL Complaint Log'!$I$9:$I$1000,"Repaired"))`,
    `=IF(B${row}="","",COUNTIFS('KTPL Complaint Log'!$B$9:$B$1000,B${row},'KTPL Complaint Log'!$I$9:$I$1000,"Pending"))`,
    `=IF(B${row}="","",IF(F${row}>0,F${row}&" complaint(s) pending","All complaints repaired"))`,
  ];
});
summarySheet.getRange("D27:F27").formulas = [[
  `=COUNTIF('KTPL Complaint Log'!$B$9:$B$1000,"<>")`,
  `=COUNTIF('KTPL Complaint Log'!$I$9:$I$1000,"Repaired")`,
  `=COUNTIF('KTPL Complaint Log'!$I$9:$I$1000,"Pending")`,
]];
summarySheet.getRange("G27").formulas = [[`=IF(D27=E27+F27,"Reconciled","CHECK STATUS COUNTS")`]];
summarySheet.getRange(`D${summaryFirstRow}:F27`).format.numberFormat = "0";
summarySheet.getRange(`A${summaryFirstRow}:G${summaryFirstRow + departments.length - 1}`).format.autofitRows();

const topCheck = await workbook.inspect({
  kind: "table",
  sheetId: "KTPL Complaint Log",
  range: `A8:K${Math.min(lastDataRow, 18)}`,
  include: "values,formulas",
  tableMaxRows: 20,
  tableMaxCols: 11,
  maxChars: 12000,
});
console.log(topCheck.ndjson);
const bottomCheck = await workbook.inspect({
  kind: "table",
  sheetId: "KTPL Complaint Log",
  range: `A${Math.max(firstDataRow, lastDataRow - 4)}:K${legendEndRow}`,
  include: "values,formulas",
  tableMaxRows: 12,
  tableMaxCols: 11,
  maxChars: 12000,
});
console.log(bottomCheck.ndjson);
const summaryCheck = await workbook.inspect({
  kind: "table",
  sheetId: "Consolidated Summary",
  range: "A6:G27",
  include: "values,formulas",
  tableMaxRows: 24,
  tableMaxCols: 7,
  maxChars: 12000,
});
console.log(summaryCheck.ndjson);
const formulaErrors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
  options: { useRegex: true, maxResults: 300 },
  summary: "final formula error scan",
});
console.log(formulaErrors.ndjson);
console.log(JSON.stringify({ complaints: complaints.length, repaired: expectedRepaired, pending: expectedPending, departments: departments.length, lastDataRow }));

for (const otherSheet of workbook.worksheets.items) {
  if (otherSheet.name === "KTPL Complaint Log") continue;
  const preview = await workbook.render({ sheetName: otherSheet.name, autoCrop: "all", scale: 1, format: "png" });
  const safeName = otherSheet.name.replace(/[^a-z0-9]+/gi, "_");
  await fs.writeFile(path.join(outputDir, `after_${safeName}.png`), new Uint8Array(await preview.arrayBuffer()));
}
for (let startRow = 1, part = 1; startRow <= legendEndRow; startRow += 50, part += 1) {
  const endRow = Math.min(startRow + 49, legendEndRow);
  const preview = await workbook.render({ sheetName: sheet.name, range: `A${startRow}:K${endRow}`, scale: 1, format: "png" });
  await fs.writeFile(path.join(outputDir, `after_KTPL_Complaint_Log_${part}.png`), new Uint8Array(await preview.arrayBuffer()));
}

await fs.mkdir(outputDir, { recursive: true });
const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(outputPath);
console.log(outputPath);
