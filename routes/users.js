const express = require('express');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');
const { avatarUpload, bannerUpload } = require('../middleware/upload');

const router = express.Router();

router.get('/:id/posts', (req, res) => {
  const userId = Number(req.params.id);
  const user = db.findUser({ id: userId });
  if (!user || user.is_banned) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
  const posts = db.getPosts()
    .filter((p) => p.user_id === userId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((post) => {
      const comment_count = db.getComments().filter((c) => c.post_id === post.id).length;
      return {
        ...post,
        username: user.username,
        display_name: user.display_name,
        avatar: user.avatar,
        comment_count,
      };
    });
  res.json(posts);
});

router.get('/:id', (req, res) => {
  const user = db.findUser({ id: Number(req.params.id) });
  if (!user || user.is_banned) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
  const { password_hash, email, role, is_banned, ...safe } = user;
  res.json(safe);
});

router.put('/profile', authMiddleware, (req, res) => {
  const { display_name, bio, theme_color } = req.body;
  db.updateUser(req.user.id, {
    display_name: display_name || '',
    bio: bio || '',
    theme_color: theme_color || '#6c5ce7',
  });
  const user = db.findUser({ id: req.user.id });
  const { password_hash, ...safe } = user;
  res.json(safe);
});

router.post('/avatar', authMiddleware, avatarUpload.single('avatar'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya seçilmedi' });
  const avatarPath = `/uploads/avatars/${req.file.filename}`;
  db.updateUser(req.user.id, { avatar: avatarPath });
  res.json({ avatar: avatarPath });
});

router.post('/banner', authMiddleware, bannerUpload.single('banner'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya seçilmedi' });
  const bannerPath = `/uploads/banners/${req.file.filename}`;
  db.updateUser(req.user.id, { banner: bannerPath });
  res.json({ banner: bannerPath });
});

module.exports = router;
