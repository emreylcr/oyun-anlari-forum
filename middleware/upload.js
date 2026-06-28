const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const { UPLOADS_ROOT } = require('../config');

const subdirs = ['avatars', 'banners', 'posts', 'comments'];
subdirs.forEach((sub) => {
  const full = path.join(UPLOADS_ROOT, sub);
  if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
});

function makeStorage(subdir) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, path.join(UPLOADS_ROOT, subdir)),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext}`);
    },
  });
}

const imageFilter = (_req, file, cb) => {
  const allowed = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) cb(null, true);
  else cb(new Error('Sadece resim ve GIF dosyaları kabul edilir'));
};

const mediaFilter = (_req, file, cb) => {
  const allowed = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.mp4', '.webm', '.mov'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) cb(null, true);
  else cb(new Error('Desteklenmeyen dosya formatı'));
};

const avatarUpload = multer({
  storage: makeStorage('avatars'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFilter,
});

const bannerUpload = multer({
  storage: makeStorage('banners'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: imageFilter,
});

const postUpload = multer({
  storage: makeStorage('posts'),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: mediaFilter,
});

const commentUpload = multer({
  storage: makeStorage('comments'),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: imageFilter,
});

module.exports = { avatarUpload, bannerUpload, postUpload, commentUpload };
