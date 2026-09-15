import fs from "node:fs/promises";
import path from "node:path";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const outputDir = "/Users/saadaa/Documents/Product-Lister-for-Shopify/outputs/019fd2f6-bc41-74f3-b54b-372b4f8c53a5";
const inputPath = path.join(outputDir, "eUpkaran_Verification_KTPL_Complaint_Format_Updated.xlsx");
const outputPath = path.join(outputDir, "eUpkaran_Verification_KTPL_Complaint_Format_Final.xlsx");

const workbook = await SpreadsheetFile.importXlsx(await FileBlob.load(inputPath));
const verification = workbook.worksheets.getItem("Verification Status");
const log = workbook.worksheets.getItem("KTPL Complaint Log");
const summary = workbook.worksheets.getItem("Consolidated Summary");

const logValues = log.getRange("A9:K197").values;
const complaintNumbers = logValues.map((row) => [row[5] == null || String(row[5]).trim() === "" ? "offline" : row[5]]);
const statuses = logValues.map((_, index) => [new Set([191, 192, 197]).has(index + 9) ? "Pending" : "Repaired"]);
log.getRange("F9:F197").values = complaintNumbers;
log.getRange("I9:I197").values = statuses;
log.getRange("K9:K197").values = statuses.map(([status]) => [status === "Pending" ? "Not Working" : "Working"]);
log.getRange("G13").values = [["Unit is not working"]];
log.getRange("F9:F197").format.numberFormat = "@";
log.getRange("I9:I197").dataValidation = { rule: { type: "list", values: ["Repaired", "Pending"] } };
verification.getRange("M9:M10").values = [["NIL"], ["CAMC under VMW INDIA PVT LTD"]];

summary.getRange("D7:F7").formulas = [[
  `=IF(B7="","",COUNTIF('KTPL Complaint Log'!$B$9:$B$197,B7))`,
  `=IF(B7="","",COUNTIFS('KTPL Complaint Log'!$B$9:$B$197,B7,'KTPL Complaint Log'!$I$9:$I$197,"Repaired"))`,
  `=IF(B7="","",COUNTIFS('KTPL Complaint Log'!$B$9:$B$197,B7,'KTPL Complaint Log'!$I$9:$I$197,"Pending"))`,
]];
summary.getRange("G7").formulas = [[
  `=IF(B7="","",IF(F7=0,"All complaints repaired",(IF((COUNTIFS('KTPL Complaint Log'!$B$9:$B$197,B7,'KTPL Complaint Log'!$C$9:$C$197,"DVT Pump 1",'KTPL Complaint Log'!$I$9:$I$197,"Pending")+COUNTIFS('KTPL Complaint Log'!$B$9:$B$197,B7,'KTPL Complaint Log'!$C$9:$C$197,"DVT Pump 2",'KTPL Complaint Log'!$I$9:$I$197,"Pending"))>0,1,0)+IF(COUNTIFS('KTPL Complaint Log'!$B$9:$B$197,B7,'KTPL Complaint Log'!$C$9:$C$197,"Portable Ventilator (Transport)",'KTPL Complaint Log'!$I$9:$I$197,"Pending")>0,1,0))&" pending equipment point(s): DVT Pump and Portable Ventilator - Verified by KTPL engineer"))`,
]];
summary.getRange("D27:F27").formulas = [[
  `=COUNTIF('KTPL Complaint Log'!$B$9:$B$197,"<>")`,
  `=COUNTIF('KTPL Complaint Log'!$I$9:$I$197,"Repaired")`,
  `=COUNTIF('KTPL Complaint Log'!$I$9:$I$197,"Pending")`,
]];
summary.getRange("G27").formulas = [[`=IF(D27=E27+F27,"Reconciled","CHECK STATUS COUNTS")`]];

verification.showGridLines = false;
verification.freezePanes.freezeRows(8);
verification.getRange("A1:M33").format.font.size = 16;
verification.getRange("A1:M1").format.font.size = 24;
verification.getRange("A2:M2").format.font.size = 20;
verification.getRange("A8:M8").format.font.size = 17;
const verificationWidths = [6, 28, 18, 19, 20, 17, 18, 16, 18, 16, 20, 18, 42];
for (let col = 0; col < verificationWidths.length; col += 1) {
  verification.getRangeByIndexes(0, col, 33, 1).format.columnWidth = verificationWidths[col];
}
verification.getRange("A9:M28").format.verticalAlignment = "center";
verification.getRange("A9:A28").format.horizontalAlignment = "center";
verification.getRange("B9:B28").format.horizontalAlignment = "left";
verification.getRange("C9:L28").format.horizontalAlignment = "center";
verification.getRange("M9:M28").format.horizontalAlignment = "left";
verification.getRange("A9:M28").format.wrapText = true;

log.showGridLines = false;
log.freezePanes.freezeRows(8);
log.getRange("A1:K202").format.font.size = 16;
log.getRange("A1:K1").format.font.size = 24;
log.getRange("A2:K2").format.font.size = 20;
log.getRange("A8:K8").format.font.size = 17;
const logWidths = [6, 20, 20, 13, 11, 17, 20, 12, 14, 10, 36];
for (let col = 0; col < logWidths.length; col += 1) {
  log.getRangeByIndexes(0, col, 202, 1).format.columnWidth = logWidths[col];
}
log.getRange("A9:K197").format.verticalAlignment = "center";
log.getRange("A9:A197").format.horizontalAlignment = "center";
log.getRange("B9:C197").format.horizontalAlignment = "left";
log.getRange("D9:F197").format.horizontalAlignment = "center";
log.getRange("G9:G197").format.horizontalAlignment = "left";
log.getRange("H9:J197").format.horizontalAlignment = "center";
log.getRange("K9:K197").format.horizontalAlignment = "left";
log.getRange("A9:K197").format.wrapText = true;
log.getRange("A8:K8").format.rowHeight = 48;

summary.showGridLines = false;
summary.freezePanes.freezeRows(6);
summary.getRange("A1:G27").format.font.size = 16;
summary.getRange("A1:G1").format.font.size = 24;
summary.getRange("A2:G2").format.font.size = 20;
summary.getRange("A6:G6").format.font.size = 17;
const summaryWidths = [6, 34, 20, 16, 16, 16, 52];
for (let col = 0; col < summaryWidths.length; col += 1) {
  summary.getRangeByIndexes(0, col, 27, 1).format.columnWidth = summaryWidths[col];
}
summary.getRange("A7:G27").format.verticalAlignment = "center";
summary.getRange("A7:A27").format.horizontalAlignment = "center";
summary.getRange("B7:B27").format.horizontalAlignment = "left";
summary.getRange("C7:F27").format.horizontalAlignment = "center";
summary.getRange("G7:G27").format.horizontalAlignment = "left";
summary.getRange("A6:G27").format.wrapText = true;
summary.getRange("A6:G6").format.rowHeight = 48;

const pendingRows = [];
let offlineCount = 0;
const finalRows = log.getRange("A9:K197").values;
for (let index = 0; index < finalRows.length; index += 1) {
  const row = finalRows[index];
  if (row[5] === "offline") offlineCount += 1;
  if (row[8] === "Pending") pendingRows.push({ row: index + 9, equipment: row[2], assetId: row[3] });
}
if (offlineCount !== 28) throw new Error(`Expected 28 offline complaint numbers, found ${offlineCount}`);
if (JSON.stringify(pendingRows.map((entry) => entry.row)) !== JSON.stringify([191, 192, 197])) throw new Error(`Unexpected pending rows: ${JSON.stringify(pendingRows)}`);

const summaryCheck = await workbook.inspect({
  kind: "table",
  sheetId: "Consolidated Summary",
  range: "A6:G27",
  include: "values,formulas",
  tableMaxRows: 24,
  tableMaxCols: 7,
  maxChars: 14000,
});
console.log(summaryCheck.ndjson);
const formulaErrors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
  options: { useRegex: true, maxResults: 300 },
  summary: "final formula error scan",
});
console.log(formulaErrors.ndjson);

const previewSpecs = [];
for (const [sheetName, range, fileName] of previewSpecs) {
  console.log(`Rendering ${fileName}`);
  const preview = await workbook.render({ sheetName, range, scale: 1, format: "png" });
  await fs.writeFile(path.join(outputDir, fileName), new Uint8Array(await preview.arrayBuffer()));
}

const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(outputPath);

const reopened = await SpreadsheetFile.importXlsx(await FileBlob.load(outputPath));
const reopenedLog = reopened.worksheets.getItem("KTPL Complaint Log");
const reopenedVerification = reopened.worksheets.getItem("Verification Status");
const reopenedSummary = reopened.worksheets.getItem("Consolidated Summary");
await fs.writeFile(path.join(outputDir, "final_workbook_data.json"), JSON.stringify({
  verification: reopened.worksheets.getItem("Verification Status").getRange("A1:M33").values,
  log: reopenedLog.getRange("A1:K197").values,
  summary: reopenedSummary.getRange("A1:G27").values,
}, null, 2));
const totals = reopenedSummary.getRange("D27:G27").values?.[0];
if (JSON.stringify(totals) !== JSON.stringify([189, 186, 3, "Reconciled"])) throw new Error(`Summary export verification failed: ${JSON.stringify(totals)}`);
if (reopenedLog.getRange("F9:F197").values.filter((row) => row[0] === "offline").length !== 28) throw new Error("offline export verification failed");
if (JSON.stringify(reopenedVerification.getRange("M9:M10").values) !== JSON.stringify([["NIL"], ["CAMC under VMW INDIA PVT LTD"]])) throw new Error("Verification remarks export verification failed");
if (reopenedLog.getRange("G13").values?.[0]?.[0] !== "Unit is not working") throw new Error("ECG cable text removal verification failed");
const exportedStatusRemarks = reopenedLog.getRange("I9:K197").values;
if (exportedStatusRemarks.filter((row) => row[2] === "Working").length !== 186 || exportedStatusRemarks.filter((row) => row[2] === "Not Working").length !== 3) throw new Error("Complaint remarks export verification failed");
if (exportedStatusRemarks.some((row) => row[2] !== (row[0] === "Pending" ? "Not Working" : "Working"))) throw new Error("Complaint status and remarks do not reconcile");
if (reopenedSummary.getRange("G7").values?.[0]?.[0] !== "2 pending equipment point(s): DVT Pump and Portable Ventilator - Verified by KTPL engineer") throw new Error("Summary remarks export verification failed");

console.log(JSON.stringify({ outputPath, offlineCount, pendingRows, totals, summaryRemarks: reopenedSummary.getRange("G7").values?.[0]?.[0] }, null, 2));
