const xlsx = require("xlsx");

/**
 * Reads and validates the Excel order file according to business rules.
 *
 * Rules:
 * 1. ORDERINCASES must not exceed 30 for any product
 * 2. UNITORDERED must not exceed 300 for any product
 * 3. TOTALCOST must be less than €500 for any product
 * 4. A store's TOTALCOST sum must not exceed €10,000
 * 5. No duplicate PRODUCTID within the same store
 * 6. PRODUCTID must match format XX-XX-XXX-XX
 *
 * Plus data-quality checks: missing/non-numeric required fields.
 */
async function readAndValidateExcel(filePath) {
  try {
    console.log(`[excel.service] Processing file: ${filePath}`);

    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    // Convert to JSON with headers
    const rows = xlsx.utils.sheet_to_json(worksheet, {
      defval: null,
      raw: false,
    });

    const errors = [];
    const storeTotals = {};
    const productMap = new Map(); // For duplicate detection: "storeid|PRODUCTID"

    const idPattern = /^\d{2}-\d{2}-\d{3}-\d{2}$/;

    /**
     * Parses a numeric field. Returns { value, valid } where valid=false
     * means the field was missing, blank, or non-numeric — distinct from
     * a legitimate 0.
     */
    function parseRequiredNumber(raw) {
      if (raw === null || raw === undefined || String(raw).trim() === "") {
        return { value: 0, valid: false };
      }
      const parsed = parseFloat(raw);
      if (isNaN(parsed)) {
        return { value: 0, valid: false };
      }
      return { value: parsed, valid: true };
    }

    rows.forEach((row, index) => {
      const rowNum = index + 2; // Excel row number (header + 1-based)

      const storeid = String(row.storeid || "").trim();
      const productId = String(row.PRODUCTID || "")
        .trim()
        .toUpperCase();

      const rowIssues = [];

      // --- Data-quality checks (missing required fields) ---
      if (!storeid) {
        rowIssues.push({
          rule: "MISSING_STOREID",
          message: "storeid is missing",
        });
      }
      if (!productId) {
        rowIssues.push({
          rule: "MISSING_PRODUCTID",
          message: "PRODUCTID is missing",
        });
      }

      const oic = parseRequiredNumber(row.ORDERINCASES);
      if (!oic.valid) {
        rowIssues.push({
          rule: "INVALID_ORDERINCASES",
          message: `ORDERINCASES is missing or non-numeric: '${row.ORDERINCASES}'`,
        });
      }

      const uo = parseRequiredNumber(row.UNITORDERED);
      if (!uo.valid) {
        rowIssues.push({
          rule: "INVALID_UNITORDERED",
          message: `UNITORDERED is missing or non-numeric: '${row.UNITORDERED}'`,
        });
      }

      const tc = parseRequiredNumber(row.TOTALCOST);
      if (!tc.valid) {
        rowIssues.push({
          rule: "INVALID_TOTALCOST",
          message: `TOTALCOST is missing or non-numeric: '${row.TOTALCOST}'`,
        });
      }

      // --- Rule 1: ORDERINCASES <= 30 ---
      if (oic.valid && oic.value > 30) {
        rowIssues.push({
          rule: "ORDERINCASES_EXCEEDED",
          message: `ORDERINCASES (${oic.value}) exceeds maximum 30`,
        });
      }

      // --- Rule 2: UNITORDERED <= 300 ---
      if (uo.valid && uo.value > 300) {
        rowIssues.push({
          rule: "UNITORDERED_EXCEEDED",
          message: `UNITORDERED (${uo.value}) exceeds maximum 300`,
        });
      }

      // --- Rule 3: TOTALCOST < 500 per product ---
      if (tc.valid && tc.value >= 500) {
        rowIssues.push({
          rule: "TOTALCOST_EXCEEDED",
          message: `TOTALCOST (€${tc.value}) exceeds maximum €500`,
        });
      }

      // --- Rule 6: Product ID format XX-XX-XXX-XX ---
      if (productId && !idPattern.test(productId)) {
        rowIssues.