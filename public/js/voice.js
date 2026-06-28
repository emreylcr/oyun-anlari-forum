let socket = null;
let localStream = null;
let peerConnections = {};
let pendingCandidates = {};
let isMuted = false;
let currentRoomId = null;
let selectedMicId = localStorage.getItem('voice_mic_id') || '';
let selectedSpeakerId = localStorage.getItem('voice_speaker_id') || '';
let speakerSupported = false;

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

document.addEventListener('DOMContentLoaded', () => {
  setupVoiceUI();
  setupVoiceSocketListeners();
  speakerSupported = typeof HTMLAudioElement.prototype.setSinkId === 'function';
});

function createSocket() {
  return io({ transports: ['websocket', 'polling'], reconnection: true });
}

function setupVoiceSocketListeners() {
  if (typeof io === 'undefined') return;
  const globalSocket = createSocket();
  globalSocket.on('voice-room-closed', ({ roomId, reason }) => {
    if (currentRoomId === roomId) {
      setVoiceStatus(reason || 'Oda kapatıldı', 'error');
      cleanupVoiceLocal();
    }
    loadVoiceRooms();
  });
  globalSocket.on('voice-room-active', () => loadVoiceRooms());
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
  document.getElementById('resume-audio')?.addEventListener('click', resumeAllAudio);
  document.getElementById('voice-backdrop')?.addEventListener('click', leaveVoiceRoom);
  document.getElementById('refresh-devices')?.addEventListener('click', () => populateDeviceLists(true));

  document.getElementById('mic-select')?.addEventListener('change', (e) => {
    switchMicrophone(e.target.value);
  });

  document.getElementById('speaker-select')?.addEventListener('change', (e) => {
    applySpeaker(e.target.value);
  });

  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    if (currentRoomId) populateDeviceLists();
  });
}

function setVoiceStatus(msg, type = 'info') {
  const el = document.getElementById('voice-status');
  if (!el) return;
  el.textContent = msg;
  el.className = `voice-status voice-status-${type}`;
}

function getAudioContainer() {
  return document.getElementById('voice-audio-container');
}

async function getAudioStream(deviceId) {
  const audio = deviceId
    ? { deviceId: { ideal: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  return navigator.mediaDevices.getUserMedia({ audio, video: false });
}

async function populateDeviceLists(showAlert = false) {
  const micSelect = document.getElementById('mic-select');
  const speakerSelect = document.getElementById('speaker-select');
  const speakerHint = document.getElementById('speaker-unsupported');
  if (!micSelect) return;

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === 'audioinput');
    const speakers = devices.filter((d) => d.kind === 'audiooutput');

    if (mics.length === 0) {
      micSelect.innerHTML = '<option value="">Mikrofon bulunamadı</option>';
    } else {
      micSelect.innerHTML = mics.map((d, i) => `
        <option value="${d.deviceId}" ${d.deviceId === selectedMicId || (!selectedMicId && i === 0) ? 'selected' : ''}>
          ${escapeHtml(d.label || `Mikrofon ${i + 1}`)}
        </option>
      `).join('');
      if (!selectedMicId && mics[0]) selectedMicId = mics[0].deviceId;
    }

    if (speakerSupported && speakers.length > 0) {
      speakerHint?.classList.add('hidden');
      speakerSelect.disabled = false;
      speakerSelect.innerHTML = speakers.map((d, i) => `
        <option value="${d.deviceId}" ${d.deviceId === selectedSpeakerId || (!selectedSpeakerId && i === 0) ? 'selected' : ''}>
          ${escapeHtml(d.label || `Hoparlör ${i + 1}`)}
        </option>
      `).join('');
      if (!selectedSpeakerId && speakers[0]) selectedSpeakerId = speakers[0].deviceId;
    } else {
      speakerHint?.classList.remove('hidden');
      speakerSelect.innerHTML = '<option value="">Varsayılan hoparlör</option>';
      speakerSelect.disabled = true;
    }

    if (showAlert) setVoiceStatus('Cihaz listesi güncellendi', 'success');
  } catch {
    if (showAlert) setVoiceStatus('Cihazlar okunamadı', 'error');
  }
}

async function switchMicrophone(deviceId) {
  if (!deviceId || !currentRoomId) return;
  selectedMicId = deviceId;
  localStorage.setItem('voice_mic_id', deviceId);

  try {
    const newStream = await getAudioStream(deviceId);
    const newTrack = newStream.getAudioTracks()[0];
    if (isMuted) newTrack.enabled = false;

    localStream?.getAudioTracks().forEach((t) => t.stop());

    await Promise.all(Object.values(peerConnections).map(async ({ pc }) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (sender) await sender.replaceTrack(newTrack);
    }));

    localStream = new MediaStream([newTrack]);
    setVoiceStatus('Mikrofon değiştirildi', 'success');
  } catch {
    setVoiceStatus('Mikrofon değiştirilemedi', 'error');
  }
}

async function applySpeaker(deviceId) {
  if (!deviceId || !speakerSupported) return;
  selectedSpeakerId = deviceId;
  localStorage.setItem('voice_speaker_id', deviceId);
  await resumeAllAudio();
  setVoiceStatus('Hoparlör değiştirildi', 'success');
}

async function ensureAudioPlay(audio) {
  if (!audio?.srcObject) return false;
  audio.muted = false;
  audio.volume = 1;
  try {
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

async function resumeAllAudio() {
  const audios = document.querySelectorAll('audio[data-voice-remote]');
  let ok = 0;
  for (const audio of audios) {
    if (selectedSpeakerId && speakerSupported) {
      try { await audio.setSinkId(selectedSpeakerId); } catch { /* ignore */ }
    }
    if (await ensureAudioPlay(audio)) ok++;
  }
  if (ok > 0) setVoiceStatus(`${ok} ses bağlantısı aktif`, 'success');
  else if (audios.length > 0) setVoiceStatus('Sesi açmak için "Sesi Aç" butonuna bas', 'warn');
  else setVoiceStatus('Bağlı — diğer kullanıcıları bekliyor', 'info');
}

function attachRemoteAudio(socketId, stream) {
  const container = getAudioContainer();
  let audio = document.getElementById(`audio-${socketId}`);
  if (!audio) {
    audio = document.createElement('audio');
    audio.id = `audio-${socketId}`;
    audio.autoplay = true;
    audio.playsInline = true;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    audio.dataset.voiceRemote = '1';
    (container || document.body).appendChild(audio);
  }
  audio.srcObject = stream;
  if (selectedSpeakerId && speakerSupported) {
    audio.setSinkId(selectedSpeakerId).catch(() => {});
  }
  ensureAudioPlay(audio).then((played) => {
    if (!played) setVoiceStatus('Ses için "Sesi Aç" butonuna dokun', 'warn');
  });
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
    const room = await api('/voice-rooms', { method: 'POST', body: JSON.stringify({ name }) });
    document.getElementById('create-room-modal').classList.remove('active');
    document.getElementById('room-name').value = '';
    await loadVoiceRooms();
    joinVoiceRoom(room.id, room.name);
  } catch (err) {
    alert(err.message);
  }
}

function showVoicePanel(roomName) {
  document.getElementById('voice-room-title').textContent = roomName;
  document.getElementById('voice-panel')?.classList.add('active');
  document.getElementById('voice-backdrop')?.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function hideVoicePanel() {
  document.getElementById('voice-panel')?.classList.remove('active');
  document.getElementById('voice-backdrop')?.classList.remove('active');
  document.body.style.overflow = '';
}

async function joinVoiceRoom(roomId, roomName) {
  if (!isLoggedIn()) {
    window.location.href = '/login.html';
    return;
  }
  if (currentRoomId === roomId) return;
  if (currentRoomId) leaveVoiceRoom();

  showVoicePanel(roomName);
  setVoiceStatus('Mikrofon izni isteniyor...', 'info');

  const user = getUser();
  try {
    try {
      localStream = await getAudioStream(selectedMicId || undefined);
    } catch {
      selectedMicId = '';
      localStorage.removeItem('voice_mic_id');
      localStream = await getAudioStream();
    }
    const track = localStream.getAudioTracks()[0];
    if (track?.getSettings().deviceId) {
      selectedMicId = track.getSettings().deviceId;
      localStorage.setItem('voice_mic_id', selectedMicId);
    }
  } catch {
    alert('Mikrofon erişimi gerekli. Tarayıcı ayarlarından izin verin.');
    hideVoicePanel();
    return;
  }

  await populateDeviceLists();

  socket = createSocket();
  currentRoomId = roomId;
  pendingCandidates = {};

  socket.on('connect', () => {
    socket.emit('join-voice-room', {
      roomId,
      userId: user.id,
      username: user.display_name || user.username,
    });
    setVoiceStatus('Odaya bağlandı', 'success');
  });

  socket.on('connect_error', () => setVoiceStatus('Bağlantı hatası', 'error'));

  socket.on('voice-members', (members) => {
    renderVoiceMembers(members);
    if (members.length > 1) resumeAllAudio();
  });

  socket.on('user-joined-voice', handleUserJoined);
  socket.on('user-left-voice', handleUserLeft);
  socket.on('voice-offer', handleOffer);
  socket.on('voice-answer', handleAnswer);
  socket.on('voice-ice-candidate', handleIceCandidate);
  socket.on('voice-room-closed', ({ roomId: closedId, reason }) => {
    if (currentRoomId === closedId) {
      alert(reason || 'Ses odası kapatıldı');
      cleanupVoiceLocal();
      loadVoiceRooms();
    }
  });

  updateMuteUI();
  setTimeout(() => resumeAllAudio(), 500);
}

function shouldInitiate(remoteSocketId) {
  return socket.id < remoteSocketId;
}

function handleUserJoined({ socketId }) {
  if (!socket.id || socketId === socket.id) return;
  if (peerConnections[socketId]) return;
  createPeerConnection(socketId, shouldInitiate(socketId));
}

function handleUserLeft({ socketId }) {
  if (peerConnections[socketId]) {
    peerConnections[socketId].pc.close();
    delete peerConnections[socketId];
  }
  delete pendingCandidates[socketId];
  document.getElementById(`audio-${socketId}`)?.remove();
}

async function flushCandidates(socketId) {
  const pc = peerConnections[socketId]?.pc;
  const queue = pendingCandidates[socketId];
  if (!pc || !queue?.length) return;
  for (const candidate of queue) {
    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch { /* ignore */ }
  }
  pendingCandidates[socketId] = [];
}

async function createPeerConnection(remoteSocketId, initiator) {
  if (peerConnections[remoteSocketId] || !localStream) return;

  const pc = new RTCPeerConnection(ICE_SERVERS);
  peerConnections[remoteSocketId] = { pc };
  pendingCandidates[remoteSocketId] = [];

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.ontrack = (event) => {
    if (event.streams[0]) attachRemoteAudio(remoteSocketId, event.streams[0]);
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('voice-ice-candidate', {
        targetSocketId: remoteSocketId,
        candidate: event.candidate,
      });
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      setVoiceStatus('Ses bağlantısı kuruldu', 'success');
      resumeAllAudio();
    } else if (pc.connectionState === 'failed') {
      setVoiceStatus('Bağlantı başarısız — odadan çıkıp tekrar gir', 'error');
    }
  };

  if (initiator) {
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      socket.emit('voice-offer', { targetSocketId: remoteSocketId, offer: pc.localDescription });
    } catch {
      setVoiceStatus('Bağlantı kurulamadı', 'error');
    }
  }
}

async function handleOffer({ offer, fromSocketId }) {
  if (!offer || !fromSocketId) return;

  if (!peerConnections[fromSocketId]) {
    await createPeerConnection(fromSocketId, false);
  }

  const { pc } = peerConnections[fromSocketId];
  if (!pc) return;

  try {
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    await flushCandidates(fromSocketId);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('voice-answer', { targetSocketId: fromSocketId, answer: pc.localDescription });
  } catch {
    setVoiceStatus('Ses teklifi işlenemedi', 'error');
  }
}

async function handleAnswer({ answer, fromSocketId }) {
  const pc = peerConnections[fromSocketId]?.pc;
  if (!pc || !answer) return;
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(answer));
    await flushCandidates(fromSocketId);
    resumeAllAudio();
  } catch { /* ignore */ }
}

async function handleIceCandidate({ candidate, fromSocketId }) {
  if (!candidate || !fromSocketId) return;
  const pc = peerConnections[fromSocketId]?.pc;
  if (!pc || !pc.remoteDescription) {
    if (!pendingCandidates[fromSocketId]) pendingCandidates[fromSocketId] = [];
    pendingCandidates[fromSocketId].push(candidate);
    return;
  }
  try {
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  } catch { /* ignore */ }
}

function renderVoiceMembers(members) {
  const list = document.getElementById('voice-members-list');
  const countEl = document.getElementById('voice-member-count');
  if (!list) return;

  const user = getUser();
  if (countEl) countEl.textContent = `${members.length} katılımcı`;

  list.innerHTML = members.map((m) => {
    const isSelf = Number(m.userId) === Number(user?.id);
    return `
      <div class="voice-member ${isSelf ? 'is-self' : ''}">
        ${avatarHtml({ username: m.username, display_name: m.username }, 'avatar-sm')}
        <span class="voice-member-name">${escapeHtml(m.username)}</span>
        ${isSelf ? '<span class="voice-member-badge">Sen</span>' : ''}
      </div>
    `;
  }).join('');
}

function updateMuteUI() {
  const btn = document.getElementById('toggle-mute');
  const icon = document.getElementById('mute-icon');
  const label = document.getElementById('mute-label');
  if (!btn) return;

  if (isMuted) {
    btn.classList.add('muted');
    if (icon) icon.textContent = '🔇';
    if (label) label.textContent = 'Sessizde';
  } else {
    btn.classList.remove('muted');
    if (icon) icon.textContent = '🎤';
    if (label) label.textContent = 'Mikrofon';
  }
}

function toggleMute() {
  if (!localStream) return;
  isMuted = !isMuted;
  localStream.getAudioTracks().forEach((t) => { t.enabled = !isMuted; });
  updateMuteUI();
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
  localStream?.getAudioTracks().forEach((t) => t.stop());
  localStream = null;
  Object.values(peerConnections).forEach(({ pc }) => pc.close());
  peerConnections = {};
  pendingCandidates = {};
  currentRoomId = null;
  isMuted = false;
  hideVoicePanel();
  getAudioContainer()?.querySelectorAll('audio').forEach((a) => a.remove());
  document.querySelectorAll('audio[data-voice-remote]').forEach((a) => a.remove());
  updateMuteUI();
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}
