const express = require('express');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');
const { commentUpload } = require('../middleware/upload');

const router = express.Router();

function enrichComment(c) {
  const user = db.findUser({ id: c.user_id });
  return {
    ...c,
    username: user?.username,
    display_name: user?.display_name,
    avatar: user?.avatar,
  };
}

router.get('/post/:postId', (req, res) => {
  const postId = Number(req.params.postId);
  const comments = db.getComments()
    .filter((c) => c.post_id === postId)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map(enrichComment);
  res.json(comments);
});

router.post('/post/:postId', authMiddleware, commentUpload.single('media'), (req, res) => {
  const content = (req.body.content || '').trim();
  if (!content && !req.file) {
    return res.status(400).json({ error: 'Yorum metni veya görsel gerekli' });
  }
  const postId = Number(req.params.postId);
  if (!db.findPost(postId)) return res.status(404).json({ error: 'Gönderi bulunamadı' });

  let media_path = null;
  if (req.file) {
    media_path = `/uploads/comments/${req.file.filename}`;
  }

  const result = db.insertComment({
    post_id: postId,
    user_id: req.user.id,
    content: content || '',
    media_path,
  });
  const comment = enrichComment(db.findComment(result.lastInsertRowid));
  res.status(201).json(comment);
});

router.delete('/:id', authMiddleware, (req, res) => {
  const comment = db.findComment(Number(req.params.id));
  if (!comment) return res.status(404).json({ error: 'Yorum bulunamadı' });
  if (comment.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  db.deleteComment(comment.id);
  res.json({ success: true });
});

module.exports = router;
