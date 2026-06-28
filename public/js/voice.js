let socket = null;
let localStream = null;
let peerConnections = {};
let isMuted = false;
let currentRoomId = null;

const ICE_SERVERS = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

document.addEventListener('DOMContentLoaded', () => {
  setupVoiceUI();
  setupVoiceSocketListeners();
});

function setupVoiceSocketListeners() {
  if (typeof io === 'undefined') return;
  const globalSocket = io();
  globalSocket.on('voice-room-closed', ({ roomId, reason }) => {
    if (currentRoomId === roomId) {
      alert(reason || 'Ses odası kapatıldı');
      cleanupVoiceLocal();
    }
    loadVoiceRooms();
  });
  globalSocket.on('voice-room-active', () => {
    loadVoiceRooms();
  });
}

function setupVoiceUI() {
  document.getElementById('btn-create-room')?.addEventListener('click', () => {
    if (!isLoggedIn()) {
      window.location.href = '/login.html';
      return;
    }
    document.getElementById('create-room-modal').classList.add('active');
  });

  document.getElementById('cancel-room')?.addEventListener('click', () => {
    document.getElementById('create-room-modal').classList.remove('active');
  });

  document.getElementById('confirm-room')?.addEventListener('click', createRoom);
  document.getElementById('leave-voice')?.addEventListener('click', leaveVoiceRoom);
  document.getElementById('toggle-mute')?.addEventListener('click', toggleMute);
}

async function loadVoiceRooms() {
  const list = document.getElementById('voice-rooms-list');
  if (!list) return;
  try {
    const rooms = await api('/voice-rooms');
    if (rooms.length === 0) {
      list.innerHTML = '<p style="color:var(--text-muted);font-size:0.8rem;text-align:center;padding:12px 0">Aktif ses odası yok</p>';
      return;
    }
    list.innerHTML = rooms.map((room) => `
      <div class="voice-room-item">
        <div>
          <div class="voice-room-name"><span class="live-dot"></span> ${escapeHtml(room.name)}</div>
          <div class="voice-room-creator">${room.creator_name || room.creator_display} · ${room.member_count || 1} kişi</div>
        </div>
        <button class="btn btn-primary btn-sm btn-join-room" data-id="${room.id}" data-name="${escapeHtml(room.name)}">Katıl</button>
      </div>
    `).join('');
    list.querySelectorAll('.btn-join-room').forEach((btn) => {
      btn.addEventListener('click', () => joinVoiceRoom(Number(btn.dataset.id), btn.dataset.name));
    });
  } catch { /* ignore */ }
}

async function createRoom() {
  const name = document.getElementById('room-name').value.trim();
  if (!name) return;
  try {
    const room = await api('/voice-rooms', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    document.getElementById('create-room-modal').classList.remove('active');
    document.getElementById('room-name').value = '';
    await loadVoiceRooms();
    joinVoiceRoom(room.id, room.name);
  } catch (err) {
    alert(err.message);
  }
}

async function joinVoiceRoom(roomId, roomName) {
  if (!isLoggedIn()) {
    window.location.href = '/login.html';
    return;
  }
  if (currentRoomId === roomId) return;

  if (currentRoomId) leaveVoiceRoom();

  const user = getUser();
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  } catch {
    alert('Mikrofon erişimi gerekli. Lütfen izin verin.');
    return;
  }

  socket = io();
  currentRoomId = roomId;

  socket.emit('join-voice-room', {
    roomId,
    userId: user.id,
    username: user.display_name || user.username,
  });

  socket.on('voice-members', renderVoiceMembers);
  socket.on('user-joined-voice', handleUserJoined);
  socket.on('user-left-voice', handleUserLeft);
  socket.on('voice-offer', handleOffer);
  socket.on('voice-answer', handleAnswer);
  socket.on('voice-ice-candidate', handleIceCandidate);
  socket.on('voice-room-closed', ({ roomId, reason }) => {
    if (currentRoomId === roomId) {
      alert(reason || 'Ses odası kapatıldı');
      cleanupVoiceLocal();
      loadVoiceRooms();
    }
  });

  document.getElementById('voice-room-title').textContent = roomName;
  document.getElementById('voice-panel').classList.add('active');
}

function handleUserJoined({ userId, username, socketId }) {
  if (socketId === socket.id) return;
  createPeerConnection(socketId, userId, username, true);
}

function handleUserLeft({ socketId }) {
  if (peerConnections[socketId]) {
    peerConnections[socketId].pc.close();
    delete peerConnections[socketId];
  }
  const audio = document.getElementById(`audio-${socketId}`);
  if (audio) audio.remove();
}

async function createPeerConnection(remoteSocketId, userId, username, initiator) {
  if (peerConnections[remoteSocketId]) return;

  const pc = new RTCPeerConnection(ICE_SERVERS);
  peerConnections[remoteSocketId] = { pc, userId, username };

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.ontrack = (event) => {
    let audio = document.getElementById(`audio-${remoteSocketId}`);
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = `audio-${remoteSocketId}`;
      audio.autoplay = true;
      document.body.appendChild(audio);
    }
    audio.srcObject = event.streams[0];
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('voice-ice-candidate', {
        targetSocketId: remoteSocketId,
        candidate: event.candidate,
      });
    }
  };

  if (initiator) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('voice-offer', { targetSocketId: remoteSocketId, offer });
  }
}

async function handleOffer({ offer, fromSocketId }) {
  await createPeerConnection(fromSocketId, null, 'Kullanıcı', false);
  const pc = peerConnections[fromSocketId].pc;
  await pc.setRemoteDescription(offer);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit('voice-answer', { targetSocketId: fromSocketId, answer });
}

async function handleAnswer({ answer, fromSocketId }) {
  const pc = peerConnections[fromSocketId]?.pc;
  if (pc) await pc.setRemoteDescription(answer);
}

async function handleIceCandidate({ candidate, fromSocketId }) {
  const pc = peerConnections[fromSocketId]?.pc;
  if (pc) await pc.addIceCandidate(candidate);
}

function renderVoiceMembers(members) {
  const list = document.getElementById('voice-members-list');
  if (!list) return;
  const user = getUser();
  list.innerHTML = members.map((m) => `
    <div class="voice-member ${m.userId === user?.id ? 'speaking' : ''}">
      ${avatarHtml({ username: m.username, display_name: m.username }, 'avatar-sm')}
      <span>${m.username}${m.userId === user?.id ? ' (Sen)' : ''}</span>
    </div>
  `).join('');
}

function toggleMute() {
  if (!localStream) return;
  isMuted = !isMuted;
  localStream.getAudioTracks().forEach((t) => { t.enabled = !isMuted; });
  const btn = document.getElementById('toggle-mute');
  btn.textContent = isMuted ? '🔇 Sessizde' : '🎤 Sessiz';
}

function leaveVoiceRoom() {
  if (socket) {
    socket.emit('leave-voice-room');
    socket.disconnect();
    socket = null;
  }
  cleanupVoiceLocal();
}

function cleanupVoiceLocal() {
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  Object.values(peerConnections).forEach(({ pc }) => pc.close());
  peerConnections = {};
  currentRoomId = null;
  isMuted = false;
  document.getElementById('voice-panel')?.classList.remove('active');
  document.querySelectorAll('audio[id^="audio-"]').forEach((a) => a.remove());
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}
