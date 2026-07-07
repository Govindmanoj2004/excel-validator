const express = require("express");
const multer = require("multer");
const path = require("path");
const { readAndValidateExcel } = require("../service/excel.service");

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) =>
    cb(null, path.join(__dirname, "../../upload")),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});

const upload = multer({ storage });

router.post("/", upload.single("file"), async (req, res) => {
  console.log(`[upload] POST /api/upload hit at ${new Date().toISOString()}`);

  if (!req.file) {
    console.log("[upload] No file received");
    return res.status(400).json({ error: "No file uploaded" });
  }

  console.log(
    `[upload] Received file: ${req.file.originalname} (${req.file.size} bytes) -> saved as ${req.file.filename}`,
  );

  try {
    const result = await readAndValidateExcel(req.file.path);
    console.log(
      `[upload] Parsed ${result.totalRows} rows, valid=${result.valid}, errors=${result.errors.length}`,
    );
    res.json(result);
  } catch (err) {
    console.error("[upload] Error while reading/validating file:", err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
