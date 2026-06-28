const express = require('express');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');
const voiceState = require('../voice-state');

const router = express.Router();

router.get('/', (_req, res) => {
  const rooms = db.getVoiceRooms()
    .filter((vr) => voiceState.isActive(vr.id))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((vr) => {
      const creator = db.findUser({ id: vr.creator_id });
      return {
        ...vr,
        creator_name: creator?.username,
        creator_display: creator?.display_name,
        member_count: voiceState.getMemberCount(vr.id),
      };
    });
  res.json(rooms);
});

router.post('/', authMiddleware, (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Oda adı gerekli' });
  }
  const result = db.insertVoiceRoom({ name: name.trim(), creator_id: req.user.id });
  const room = db.findVoiceRoom(result.lastInsertRowid);
  const creator = db.findUser({ id: room.creator_id });
  res.status(201).json({ ...room, creator_name: creator?.username });
});

router.delete('/:id', authMiddleware, (req, res) => {
  const room = db.findVoiceRoom(Number(req.params.id));
  if (!room) return res.status(404).json({ error: 'Oda bulunamadı' });
  if (room.creator_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  db.deleteVoiceRoom(room.id);
  res.json({ success: true });
});

module.exports = router;
