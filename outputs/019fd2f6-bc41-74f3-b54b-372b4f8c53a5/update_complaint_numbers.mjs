import fs from "node:fs/promises";
import path from "node:path";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const outputDir = "/Users/saadaa/Documents/Product-Lister-for-Shopify/outputs/019fd2f6-bc41-74f3-b54b-372b4f8c53a5";
const inputPath = "/Users/saadaa/Downloads/eUpkaran_Verification_KTPL_Complaint_Format_Updated.xlsx";
const outputPath = path.join(outputDir, "eUpkaran_Verification_KTPL_Complaint_Format_Updated.xlsx");

const input = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(input);
const sheet = workbook.worksheets.getItem("KTPL Complaint Log");

function displayDate(value) {
  if (typeof value !== "number") return String(value ?? "");
  const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
  return `${date.getUTCDate()}-${date.getUTCMonth() + 1}-${date.getUTCFullYear()}`;
}

const used = sheet.getUsedRange(true);
const rows = used.values;
const missing = [];
for (let index = 8; index < rows.length; index += 1) {
  const row = rows[index] ?? [];
  if (!row[1] || row[0] === "LEGEND:") continue;
  if (row[5] == null || String(row[5]).trim() === "") {
    missing.push({ row: index + 1, equipment: row[2], assetId: row[3], complaintDate: displayDate(row[4]), nature: row[6] });
  }
}

await fs.writeFile(path.join(outputDir, "missing_complaints.json"), JSON.stringify(missing, null, 2));

const updates = new Map([
  [10, "13/125071200024"],
  [12, "13/125011700027"], [13, "13/126053100012"],
  [15, "13/125071200016"], [16, "13/125111100007"], [17, "13/126041000038"], [18, "13/126052200069"],
  [20, "13/125081700013"], [21, "13/125120900054"], [22, "13/126052000076"],
  [24, "13/125052200057"], [25, "13/125070900057"], [27, "13/125121900091"],
  [29, "13/125111700020"], [30, "13/126011100002"],
  [34, "13/125070900054"], [36, "13/126030500005"],
  [38, "13/125042400111"], [39, "13/125071200023"], [40, "13/125120500039"], [41, "13/126011300028"], [42, "13/126042300070"],
  [45, "13/125070900055"], [46, "13/125081800173"], [47, "13/125120500035"], [49, "13/125121900101"], [50, "13/126011300026"], [51, "13/126032300023"], [52, "13/126040500026"], [53, "13/126053100004"],
  [56, "13/125071100027"], [57, "13/125081900060"], [58, "13/126011100001"], [59, "13/126060900211"],
  [60, "13/124052300039"], [61, "13/125012900020"], [62, "13/125032500007"], [63, "13/125040400033"], [64, "13/125052200053"], [65, "13/125120600159"], [66, "13/125121300010"],
  [67, "13/124052300038"], [68, "13/124102100063"], [69, "13/125011400016"], [70, "13/125012200096"], [71, "13/125032500011"], [72, "13/125041100016"], [73, "13/125121300151"],
  [74, "13/124052300037"], [75, "13/124102100068"], [76, "13/125032500017"], [77, "13/125072300153"], [78, "13/125120300120"], [79, "13/125121300014"],
  [80, "13/124052300031"], [81, "13/124102100066"], [84, "13/125111600020"], [85, "13/125121300136"],
  [86, "13/124052300029"], [87, "13/124102100067"], [88, "13/124120300063"], [89, "13/125032500008"], [91, "13/125121300024"],
  [92, "13/124052300032"], [93, "13/124121800056"], [94, "13/125011000067"], [95, "13/125012800087"], [97, "13/125121300138"],
  [98, "13/124052300035"], [99, "13/124101900023"], [100, "13/124120300060"], [101, "13/125032200023"], [104, "13/125113000013"], [105, "13/125121300141"],
  [106, "13/124052300034"], [107, "13/124102100064"], [109, "13/125101600015"], [110, "13/125120600138"], [111, "13/125121300413"],
  [112, "13/124052300036"], [113, "13/124102100065"], [114, "13/124120300061"], [116, "13/125032500018"], [117, "13/125040700028"], [118, "13/125052200052"], [120, "13/125120600037"], [121, "13/125121300140"],
  [122, "13/125071100179"], [123, "13/126020400045"],
  [124, "13/125042500084"], [125, "13/125081900130"],
  [128, "13/125100400010"], [129, "13/126020400044"],
  [130, "13/125102400014"], [131, "13/126032800062"],
  [134, "13/126033000016"],
  [135, "13/125042500087"], [136, "13/125082000015"], [137, "13/125102400013"],
  [139, "13/126020300124"],
  [141, "13/126071100128"], [142, "13/125082000204"],
  [144, "13/126020300014"],
  [145, "13/126050100022"],
  [146, "13/125021000015"], [148, "13/125082700046"], [149, "13/125090400027"], [150, "13/125112100054"], [151, "13/126011700025"], [152, "13/126021900018"], [153, "13/126052000054"], [154, "13/126053100013"],
  [156, "13/125103000135"],
  [157, "13/125030800025"], [158, "13/125050500026"],
  [160, "13/125120300003"], [161, "13/126050100026"],
  [162, "13/125110700128"], [163, "13/125111500020"],
  [164, "13/125030800071"], [166, "13/125092100021"], [167, "13/125110300142"],
  [169, "13/125070600034"],
  [170, "13/124110700106"], [171, "13/125062000239"],
  [172, "13/124072200070"], [173, "13/124111300030"], [174, "13/125050300183"], [175, "13/125062100095"], [176, "13/125073100157"], [177, "13/125112900062"],
  [178, "13/125042400114"], [179, "13/125062100092"], [180, "13/125092700069"], [181, "13/125121600077"], [182, "13/126021900016"],
  [183, "13/125042500093"], [184, "13/125122900119"], [185, "13/126051400007"],
  [187, "13/126060100176"],
  [188, "13/125042400145"], [189, "13/125061300093"],
  [190, "13/124102200043"], [192, "13/126020500041"],
  [193, "13/125061200116"], [194, "13/125061200115"], [195, "13/125061200113"], [196, "13/125061200112"],
  [197, "13/125070400056"],
]);

const missingRows = new Set(missing.map((entry) => entry.row));
for (const [row, complaintNumber] of updates) {
  if (!missingRows.has(row)) throw new Error(`Row ${row} is not an empty complaint-number row`);
  if (!/^13\/1\d{11}$/.test(complaintNumber)) throw new Error(`Invalid complaint number at row ${row}: ${complaintNumber}`);
  const sourceRow = rows[row - 1];
  if (!sourceRow?.[1] || !sourceRow?.[2] || !sourceRow?.[3] || !sourceRow?.[4]) throw new Error(`Incomplete matching fields at row ${row}`);
  sheet.getRange(`F${row}`).values = [[complaintNumber]];
}

const written = sheet.getRange("F9:F197").values;
for (const [row, complaintNumber] of updates) {
  if (written[row - 9]?.[0] !== complaintNumber) throw new Error(`Write verification failed at row ${row}`);
}

const remainingBlankRows = [];
for (let row = 9; row <= 197; row += 1) {
  const complaintNumber = sheet.getRange(`F${row}`).values?.[0]?.[0];
  if (complaintNumber == null || String(complaintNumber).trim() === "") remainingBlankRows.push(row);
}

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
  summary: "formula error scan",
});
console.log(formulaErrors.ndjson);

for (const otherSheet of workbook.worksheets.items) {
  if (otherSheet.name === sheet.name) continue;
  const preview = await workbook.render({ sheetName: otherSheet.name, autoCrop: "all", scale: 1, format: "png" });
  const safeName = otherSheet.name.replace(/[^a-z0-9]+/gi, "_");
  await fs.writeFile(path.join(outputDir, `complaint_update_${safeName}.png`), new Uint8Array(await preview.arrayBuffer()));
}
for (let startRow = 1, part = 1; startRow <= 202; startRow += 50, part += 1) {
  const endRow = Math.min(startRow + 49, 202);
  const preview = await workbook.render({ sheetName: sheet.name, range: `A${startRow}:K${endRow}`, scale: 1, format: "png" });
  await fs.writeFile(path.join(outputDir, `complaint_update_KTPL_Complaint_Log_${part}.png`), new Uint8Array(await preview.arrayBuffer()));
}

const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(outputPath);

const reopened = await SpreadsheetFile.importXlsx(await FileBlob.load(outputPath));
const reopenedLog = reopened.worksheets.getItem("KTPL Complaint Log");
for (const [row, complaintNumber] of updates) {
  if (reopenedLog.getRange(`F${row}`).values?.[0]?.[0] !== complaintNumber) throw new Error(`Export verification failed at row ${row}`);
}
const reopenedSummary = reopened.worksheets.getItem("Consolidated Summary").getRange("D27:G27").values?.[0];
if (JSON.stringify(reopenedSummary) !== JSON.stringify([189, 175, 14, "Reconciled"])) throw new Error(`Summary verification failed: ${JSON.stringify(reopenedSummary)}`);

console.log(JSON.stringify({
  outputPath,
  sheet: sheet.name,
  rowCount: rows.length,
  originalMissingCount: missing.length,
  updatedCount: updates.size,
  remainingBlankCount: remainingBlankRows.length,
  remainingBlankRows,
  summaryTotals: reopenedSummary,
}, null, 2));
