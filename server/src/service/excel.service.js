const xlsx = require("xlsx");
async function readAndValidateExcel(filePath) {
  try {
    console.log(`[excel.service] Processing file: ${filePath}`);

    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    const rows = xlsx.utils.sheet_to_json(worksheet, {
      defval: null,
      raw: false,
    });

    const errors = [];
    const storeTotals = {};
    const productMap = new Map();
    const idPattern = /^\d{2}-\d{2}-\d{3}-\d{2}$/;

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
      const rowNum = index + 2;

      const storeid = String(row.storeid || "").trim();
      const productId = String(row.PRODUCTID || "")
        .trim()
        .toUpperCase();

      const rowIssues = [];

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

      if (oic.valid && oic.value > 30) {
        rowIssues.push({
          rule: "ORDERINCASES_EXCEEDED",
          message: `ORDERINCASES (${oic.value}) exceeds maximum 30`,
        });
      }

      if (uo.valid && uo.value > 300) {
        rowIssues.push({
          rule: "UNITORDERED_EXCEEDED",
          message: `UNITORDERED (${uo.value}) exceeds maximum 300`,
        });
      }

      if (tc.valid && tc.value >= 500) {
        rowIssues.push({
          rule: "TOTALCOST_EXCEEDED",
          message: `TOTALCOST (€${tc.value}) exceeds maximum €500`,
        });
      }

      if (productId && !idPattern.test(productId)) {
        rowIssues.push({
          rule: "INVALID_PRODUCTID_FORMAT",
          message: `Invalid PRODUCTID format: '${productId}' (expected XX-XX-XXX-XX)`,
        });
      }

      if (storeid && tc.valid) {
        storeTotals[storeid] = (storeTotals[storeid] || 0) + tc.value;
      }

      if (storeid && productId) {
        const key = `${storeid}|${productId}`;
        if (!productMap.has(key)) productMap.set(key, []);
        productMap.get(key).push(rowNum);
      }

      if (rowIssues.length > 0) {
        errors.push({
          type: "ROW",
          row: rowNum,
          storeid,
          PRODUCTID: productId,
          issues: rowIssues,
        });
      }
    });

    Object.keys(storeTotals).forEach((store) => {
      const total = Math.round(storeTotals[store] * 100) / 100;
      storeTotals[store] = total;

      if (total > 10000) {
        errors.push({
          type: "STORE_TOTAL",
          row: null,
          storeid: store,
          issues: [
            {
              rule: "STORE_TOTAL_EXCEEDED",
              message: `Store total cost €${total.toFixed(2)} exceeds limit of €10,000`,
            },
          ],
        });
      }
    });

    productMap.forEach((rowNumbers, key) => {
      if (rowNumbers.length > 1) {
        const [store, pid] = key.split("|");
        errors.push({
          type: "DUPLICATE",
          row: null,
          storeid: store,
          PRODUCTID: pid,
          issues: [
            {
              rule: "DUPLICATE_PRODUCTID",
              message: `Duplicate PRODUCTID in this store (appears in rows: ${rowNumbers.join(", ")})`,
            },
          ],
        });
      }
    });

    const result = {
      totalRows: rows.length,
      valid: errors.length === 0,
      errors,
      storeTotals,
      data: rows,
    };

    console.log(
      `[excel.service] Validation completed. Valid: ${result.valid}, Errors found: ${errors.length}`,
    );
    return result;
  } catch (error) {
    console.error("[excel.service] Error processing Excel:", error.message);
    throw new Error(`Failed to process Excel file: ${error.message}`);
  }
}

module.exports = { readAndValidateExcel };
