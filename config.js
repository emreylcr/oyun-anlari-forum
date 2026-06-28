const path = require('path');
const fs = require('fs');

const UPLOADS_ROOT = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads');
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

[path.dirname(DATA_FILE), UPLOADS_ROOT].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

module.exports = { UPLOADS_ROOT, DATA_FILE };
