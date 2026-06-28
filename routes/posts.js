const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');
const { postUpload } = require('../middleware/upload');
const { UPLOADS_ROOT } = require('../config');

const router = express.Router();

function deleteUploadedFile(webPath) {
  if (!webPath || !webPath.startsWith('/uploads/')) return;
  const relative = webPath.replace(/^\/uploads\//, '');
  const full = path.join(UPLOADS_ROOT, relative);
  if (fs.existsSync(full)) {
    try { fs.unlinkSync(full); } catch { /* ignore */ }
  }
}

function enrichPost(post) {
  const user = db.findUser({ id: post.user_id });
  if (!user || user.is_banned) return null;
  const comment_count = db.getComments().filter((c) => c.post_id === post.id).length;
  return {
    ...post,
    user_id: user.id,
    username: user.username,
    display_name: user.display_name,
    avatar: user.avatar,
    comment_count,
  };
}

router.get('/', (_req, res) => {
  const posts = db.getPosts()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(enrichPost)
    .filter(Boolean);
  res.json(posts);
});

router.get('/:id', (req, res) => {
  const post = enrichPost(db.findPost(Number(req.params.id)));
  if (!post) return res.status(404).json({ error: 'Gönderi bulunamadı' });
  res.json(post);
});

router.post('/', authMiddleware, postUpload.single('media'), (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: 'Başlık ve açıklama gerekli' });
  }
  let media_type = null;
  let media_path = null;
  if (req.file) {
    const ext = path.extname(req.file.filename).toLowerCase();
    media_type = ['.mp4', '.webm', '.mov'].includes(ext) ? 'video' : 'image';
    media_path = `/uploads/posts/${req.file.filename}`;
  }
  const result = db.insertPost({
    user_id: req.user.id, title, content, media_type, media_path,
  });
  const post = enrichPost(db.findPost(result.lastInsertRowid));
  res.status(201).json(post);
});

router.delete('/:id', authMiddleware, (req, res) => {
  const post = db.findPost(Number(req.params.id));
  if (!post) return res.status(404).json({ error: 'Gönderi bulunamadı' });
  if (post.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  db.getComments()
    .filter((c) => c.post_id === post.id)
    .forEach((c) => { if (c.media_path) deleteUploadedFile(c.media_path); });
  if (post.media_path) deleteUploadedFile(post.media_path);
  db.deletePost(post.id);
  res.json({ success: true });
});

module.exports = router;
