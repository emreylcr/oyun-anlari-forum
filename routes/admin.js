const express = require('express');
const db = require('../database');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');

const router = express.Router();

router.use(authMiddleware, adminMiddleware);

router.get('/users', (_req, res) => {
  const users = db.getUsers()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((u) => {
      const { password_hash, ...safe } = u;
      return {
        ...safe,
        post_count: db.getPosts().filter((p) => p.user_id === u.id).length,
      };
    });
  res.json(users);
});

router.put('/users/:id/ban', (req, res) => {
  const { banned } = req.body;
  const user = db.findUser({ id: Number(req.params.id) });
  if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
  if (user.role === 'admin') return res.status(403).json({ error: 'Admin engellenemez' });
  db.updateUser(user.id, { is_banned: banned ? 1 : 0 });
  res.json({ success: true, is_banned: banned });
});

router.put('/users/:id/role', (req, res) => {
  const { role } = req.body;
  if (!['user', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Geçersiz rol' });
  }
  db.updateUser(Number(req.params.id), { role });
  res.json({ success: true, role });
});

router.delete('/users/:id', (req, res) => {
  const user = db.findUser({ id: Number(req.params.id) });
  if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
  if (user.role === 'admin') return res.status(403).json({ error: 'Admin silinemez' });
  db.deleteUser(user.id);
  res.json({ success: true });
});

router.delete('/posts/:id', (req, res) => {
  db.deletePost(Number(req.params.id));
  res.json({ success: true });
});

router.get('/stats', (_req, res) => {
  res.json({
    users: db.getUsers().length,
    posts: db.getPosts().length,
    comments: db.getComments().length,
    banned: db.getUsers().filter((u) => u.is_banned).length,
  });
});

module.exports = router;
