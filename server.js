const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const cors = require('cors');
const multer = require('multer');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const postRoutes = require('./routes/posts');
const commentRoutes = require('./routes/comments');
const adminRoutes = require('./routes/admin');
const voiceRoutes = require('./routes/voice');
const voiceState = require('./voice-state');
const db = require('./database');
const { UPLOADS_ROOT } = require('./config');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOADS_ROOT));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/voice-rooms', voiceRoutes);

io.on('connection', (socket) => {
  socket.on('join-voice-room', ({ roomId, userId, username }) => {
    const id = Number(roomId);
    if (!db.findVoiceRoom(id)) {
      socket.emit('voice-room-closed', { roomId: id, reason: 'Oda bulunamadı' });
      return;
    }

    const roomKey = `voice-${id}`;
    socket.join(roomKey);
    socket.voiceRoomId = id;
    socket.userId = userId;
    socket.username = username;

    voiceState.addMember(id, socket.id, { userId, username });

    const members = voiceState.getMembers(id);
    io.to(roomKey).emit('voice-members', members);
    io.emit('voice-room-active', { roomId: id, memberCount: members.length });

    socket.to(roomKey).emit('user-joined-voice', { userId, username, socketId: socket.id });

    members
      .filter((m) => m.socketId !== socket.id)
      .forEach((member) => {
        socket.emit('user-joined-voice', {
          userId: member.userId,
          username: member.username,
          socketId: member.socketId,
        });
      });
  });

  socket.on('voice-offer', ({ targetSocketId, offer }) => {
    io.to(targetSocketId).emit('voice-offer', { offer, fromSocketId: socket.id });
  });

  socket.on('voice-answer', ({ targetSocketId, answer }) => {
    io.to(targetSocketId).emit('voice-answer', { answer, fromSocketId: socket.id });
  });

  socket.on('voice-ice-candidate', ({ targetSocketId, candidate }) => {
    io.to(targetSocketId).emit('voice-ice-candidate', { candidate, fromSocketId: socket.id });
  });

  socket.on('leave-voice-room', () => {
    leaveVoiceRoom(socket);
  });

  socket.on('disconnect', () => {
    leaveVoiceRoom(socket);
  });
});

function leaveVoiceRoom(socket) {
  if (!socket.voiceRoomId) return;
  const roomId = Number(socket.voiceRoomId);
  const roomKey = `voice-${roomId}`;
  socket.leave(roomKey);

  const remaining = voiceState.removeMember(roomId, socket.id);

  socket.to(roomKey).emit('user-left-voice', { socketId: socket.id, userId: socket.userId });

  if (remaining > 0) {
    io.to(roomKey).emit('voice-members', voiceState.getMembers(roomId));
    io.emit('voice-room-active', { roomId, memberCount: remaining });
  } else {
    db.deleteVoiceRoom(roomId);
    io.emit('voice-room-closed', { roomId, reason: 'Oda boşaldı' });
  }

  socket.voiceRoomId = null;
}

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: 'Dosya çok büyük' });
  }
  res.status(400).json({ error: err.message || 'Bir hata oluştu' });
});

const HOST = process.env.HOST || '0.0.0.0';
const PORT = process.env.PORT || 3000;

db.getVoiceRooms().forEach((room) => db.deleteVoiceRoom(room.id));

server.listen(PORT, HOST, () => {
  console.log(`Forum sunucusu http://${HOST}:${PORT} adresinde çalışıyor`);
});
