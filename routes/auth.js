const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database');
const { authMiddleware, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

router.post('/register', (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Tüm alanları doldurun' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Şifre en az 6 karakter olmalı' });
  }
  if (db.findUser({ username }) || db.getUsers().find((u) => u.email === email)) {
    return res.status(400).json({ error: 'Kullanıcı adı veya e-posta zaten kullanılıyor' });
  }
  const hash = bcrypt.hashSync(password, 10);
  const result = db.insertUser({
    username, email, password_hash: hash, role: 'user', display_name: username,
    bio: '', avatar: null, banner: null, theme_color: '#6c5ce7', is_banned: 0,
  });
  const user = { id: result.lastInsertRowid, username, role: 'user' };
  const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { ...user, display_name: username } });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.findUser({ username });
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı' });
  }
  if (user.is_banned) {
    return res.status(403).json({ error: 'Hesabınız engellenmiş' });
  }
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  res.json({
    token,
    user: {
      id: user.id, username: user.username, role: user.role,
      display_name: user.display_name, avatar: user.avatar, banner: user.banner,
    },
  });
});

router.get('/me', authMiddleware, (req, res) => {
  const user = db.findUser({ id: req.user.id });
  if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
  const { password_hash, ...safe } = user;
  res.json(safe);
});

module.exports = router;
