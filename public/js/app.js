const API = '/api';

function getToken() {
  return localStorage.getItem('token');
}

function getUser() {
  const u = localStorage.getItem('user');
  return u ? JSON.parse(u) : null;
}

function setAuth(token, user) {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}

function clearAuth() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

function isLoggedIn() {
  return !!getToken();
}

async function api(path, options = {}) {
  const headers = { ...options.headers };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Bir hata oluştu');
  return data;
}

function apiUpload(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API}${path}`);
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100), e.loaded, e.total);
      }
    });

    xhr.addEventListener('load', () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || 'Yükleme başarısız'));
    });

    xhr.addEventListener('error', () => reject(new Error('Bağlantı hatası')));
    xhr.addEventListener('abort', () => reject(new Error('Yükleme iptal edildi')));
    xhr.send(formData);
  });
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function canDeletePost(post) {
  const user = getUser();
  if (!user) return false;
  return user.id === post.user_id || user.role === 'admin';
}

async function deletePost(id, onSuccess) {
  if (!confirm('Bu paylaşımı silmek istediğine emin misin? Dosya da kalıcı olarak silinir.')) return;
  try {
    await api(`/posts/${id}`, { method: 'DELETE' });
    if (onSuccess) onSuccess();
  } catch (err) {
    alert(err.message);
  }
}

function avatarHtml(user, size = '') {
  const cls = `avatar ${size}`;
  if (user.avatar) {
    return `<img src="${user.avatar}" class="${cls}" alt="${user.display_name || user.username}">`;
  }
  const initial = (user.display_name || user.username || '?')[0].toUpperCase();
  return `<div class="${cls} avatar-placeholder">${initial}</div>`;
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function showAlert(container, message, type = 'error') {
  const el = document.createElement('div');
  el.className = `alert alert-${type}`;
  el.textContent = message;
  container.prepend(el);
  setTimeout(() => el.remove(), 4000);
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}

function renderCommentItem(c) {
  const mediaHtml = c.media_path
    ? `<img src="${c.media_path}" class="comment-media" alt="Yorum görseli" onclick="window.open('${c.media_path}','_blank')">`
    : '';
  const textHtml = c.content ? `<div class="comment-text">${escapeHtml(c.content)}</div>` : '';
  return `
    <div class="comment">
      ${avatarHtml({ username: c.username, display_name: c.display_name, avatar: c.avatar }, 'avatar-sm')}
      <div class="comment-body">
        <div class="comment-author">${escapeHtml(c.display_name || c.username)}</div>
        ${textHtml}
        ${mediaHtml}
        <div class="comment-date">${formatDate(c.created_at)}</div>
      </div>
    </div>
  `;
}

function commentFormHtml(postId) {
  if (!isLoggedIn()) {
    return `<p class="comment-login-hint"><a href="/login.html">Giriş yap</a> yorum yapmak için</p>`;
  }
  return `
    <form class="comment-form" data-post-id="${postId}">
      <textarea class="form-control comment-input" placeholder="Yorumunu yaz..." rows="2"></textarea>
      <div class="comment-preview hidden" id="comment-preview-${postId}"></div>
      <div class="comment-form-actions">
        <div>
          <input type="file" class="comment-file-input hidden" id="comment-file-${postId}" accept="image/*,.gif">
          <button type="button" class="comment-attach-btn" data-post-id="${postId}">📎 Fotoğraf / GIF</button>
        </div>
        <button type="submit" class="btn btn-primary btn-sm">Gönder</button>
      </div>
    </form>
  `;
}

const commentMediaFiles = {};

function setupCommentForms(container) {
  container.querySelectorAll('.comment-attach-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(`comment-file-${btn.dataset.postId}`)?.click();
    });
  });

  container.querySelectorAll('.comment-file-input').forEach((input) => {
    input.addEventListener('change', () => {
      const postId = input.id.replace('comment-file-', '');
      const preview = document.getElementById(`comment-preview-${postId}`);
      if (!input.files[0] || !preview) return;
      commentMediaFiles[postId] = input.files[0];
      const url = URL.createObjectURL(input.files[0]);
      preview.classList.remove('hidden');
      preview.innerHTML = `
        <img src="${url}" alt="Önizleme">
        <button type="button" class="comment-preview-remove" data-post-id="${postId}">✕</button>
      `;
      preview.querySelector('.comment-preview-remove')?.addEventListener('click', () => {
        delete commentMediaFiles[postId];
        input.value = '';
        preview.classList.add('hidden');
        preview.innerHTML = '';
      });
    });
  });

  container.querySelectorAll('.comment-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const postId = form.dataset.postId;
      const text = form.querySelector('.comment-input').value.trim();
      const file = commentMediaFiles[postId];
      if (!text && !file) return;

      const formData = new FormData();
      if (text) formData.append('content', text);
      if (file) formData.append('media', file);

      try {
        await api(`/comments/post/${postId}`, { method: 'POST', body: formData });
        form.querySelector('.comment-input').value = '';
        delete commentMediaFiles[postId];
        const preview = document.getElementById(`comment-preview-${postId}`);
        if (preview) { preview.classList.add('hidden'); preview.innerHTML = ''; }
        const fileInput = document.getElementById(`comment-file-${postId}`);
        if (fileInput) fileInput.value = '';
        await refreshComments(postId);
        updateCommentCount(postId);
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

async function refreshComments(postId) {
  const list = document.getElementById(`comments-list-${postId}`);
  if (!list) return;
  try {
    const comments = await api(`/comments/post/${postId}`);
    if (comments.length === 0) {
      list.innerHTML = '<p style="color:var(--text-muted);font-size:0.85rem;padding:4px 0">Henüz yorum yok</p>';
      return;
    }
    list.innerHTML = comments.map(renderCommentItem).join('');
  } catch { /* ignore */ }
}

async function updateCommentCount(postId) {
  try {
    const comments = await api(`/comments/post/${postId}`);
    const btn = document.querySelector(`.toggle-comments[data-post-id="${postId}"]`);
    if (btn) btn.innerHTML = `💬 ${comments.length} yorum`;
  } catch { /* ignore */ }
}

async function togglePostComments(postId) {
  const section = document.getElementById(`post-comments-${postId}`);
  if (!section) return;
  const isOpen = section.classList.contains('open');
  if (isOpen) {
    section.classList.remove('open');
    return;
  }
  section.classList.add('open');
  await refreshComments(postId);
}

function updateNavbar() {
  const nav = document.getElementById('nav-auth');
  if (!nav) return;
  const user = getUser();
  if (user) {
    nav.innerHTML = `
      <a href="/profile.html" class="nav-user">
        ${avatarHtml(user, 'avatar-sm')}
        ${user.display_name || user.username}
      </a>
      ${user.role === 'admin' ? '<a href="/admin.html">Admin</a>' : ''}
      <a href="#" id="btn-logout">Çıkış</a>
    `;
    document.getElementById('btn-logout')?.addEventListener('click', (e) => {
      e.preventDefault();
      clearAuth();
      window.location.href = '/';
    });
  } else {
    nav.innerHTML = `
      <a href="/login.html">Giriş</a>
      <a href="/register.html" class="btn-nav-cta">Kayıt Ol</a>
    `;
  }
}

document.addEventListener('DOMContentLoaded', updateNavbar);
