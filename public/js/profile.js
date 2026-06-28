document.addEventListener('DOMContentLoaded', async () => {
  if (!isLoggedIn()) {
    window.location.href = '/login.html';
    return;
  }
  await loadProfile();
});

async function loadProfile() {
  const container = document.getElementById('profile-container');
  try {
    const user = await api('/auth/me');
    const posts = await api(`/users/${user.id}/posts`).catch(() => []);
    container.innerHTML = renderProfile(user, posts);
    setupProfileEvents(user);
    document.getElementById('profile-loading')?.remove();
  } catch {
    clearAuth();
    window.location.href = '/login.html';
  }
}

function renderProfilePosts(posts) {
  if (posts.length === 0) {
    return `
      <div class="card empty-state" style="padding:40px">
        <div class="empty-state-icon">📭</div>
        <h3>Henüz paylaşım yok</h3>
        <p>İlk oyun anını ana sayfadan paylaş!</p>
        <a href="/" class="btn btn-primary btn-sm" style="margin-top:12px">Paylaş</a>
      </div>`;
  }

  return `
    <div class="profile-posts-grid">
      ${posts.map((post) => {
        let thumb = '<div class="profile-post-thumb-placeholder">📝</div>';
        if (post.media_path) {
          if (post.media_type === 'video') {
            thumb = `<video src="${post.media_path}" class="profile-post-thumb" muted></video>`;
          } else {
            thumb = `<img src="${post.media_path}" class="profile-post-thumb" alt="${escapeHtml(post.title)}">`;
          }
        }
        return `
          <a href="/post.html?id=${post.id}" class="profile-post-item">
            ${thumb}
            <div class="profile-post-meta">
              <div class="profile-post-title">${escapeHtml(post.title)}</div>
              <div class="profile-post-stats">💬 ${post.comment_count || 0} · ${formatDate(post.created_at)}</div>
            </div>
          </a>`;
      }).join('')}
    </div>`;
}

function renderProfile(user, posts = []) {
  const bannerStyle = user.banner
    ? `<img src="${user.banner}" class="profile-banner" alt="Banner">`
    : `<div class="profile-banner" style="background:linear-gradient(135deg,${user.theme_color || '#6c5ce7'},#a29bfe)"></div>`;

  const colors = ['#7c6df0', '#34d399', '#f87171', '#60a5fa', '#fbbf24', '#f472b6', '#22d3ee', '#374151'];

  return `
    <div class="card profile-card">
      <div class="profile-header">
        ${bannerStyle}
        <div class="profile-avatar-wrap">
          ${avatarHtml(user, 'avatar-lg')}
        </div>
      </div>
      <div class="profile-info">
        <div class="profile-name">${escapeHtml(user.display_name || user.username)}</div>
        <div class="profile-username">@${user.username}</div>
        <div class="profile-bio">${user.bio ? escapeHtml(user.bio) : 'Henüz biyografi eklenmemiş.'}</div>
        <div class="profile-posts-count" style="margin-top:12px">${posts.length} paylaşım</div>
      </div>
    </div>

    <div class="card profile-posts-section">
      <div class="profile-posts-header">
        <div class="card-title" style="margin:0">
          <div class="card-icon">📸</div>
          Paylaşımlarım
        </div>
      </div>
      ${renderProfilePosts(posts)}
    </div>

    <div class="card" style="margin-top:24px">
      <div class="card-title">
        <div class="card-icon">⚙️</div>
        Profil Ayarları
      </div>
      <div id="profile-alert"></div>
      <div class="profile-settings">
        <div>
          <div class="settings-section-title">Genel Bilgiler</div>
          <form id="profile-form">
            <div class="form-group">
              <label>Görünen Ad</label>
              <input type="text" class="form-control" id="display-name" value="${escapeHtml(user.display_name || '')}">
            </div>
            <div class="form-group">
              <label>Biyografi</label>
              <textarea class="form-control" id="bio" placeholder="Kendini tanıt...">${escapeHtml(user.bio || '')}</textarea>
            </div>
            <div class="form-group">
              <label>Tema Rengi</label>
              <div class="color-picker-wrap" id="color-picker">
                ${colors.map((c) => `
                  <div class="color-swatch ${c === (user.theme_color || '#7c6df0') ? 'active' : ''}"
                       style="background:${c}" data-color="${c}"></div>
                `).join('')}
              </div>
              <input type="hidden" id="theme-color" value="${user.theme_color || '#7c6df0'}">
            </div>
            <button type="submit" class="btn btn-primary">Değişiklikleri Kaydet</button>
          </form>
        </div>
        <div>
          <div class="settings-section-title">Görsel</div>
          <div class="form-group">
            <label>Profil Fotoğrafı</label>
            <div class="upload-zone" id="avatar-zone">
              <input type="file" id="avatar-input" accept="image/*,.gif">
              <div class="upload-zone-icon">📷</div>
              <p>Fotoğraf veya GIF yükle</p>
              <p class="hint">Maks. 5 MB</p>
            </div>
          </div>
          <div class="form-group">
            <label>Banner</label>
            <div class="upload-zone" id="banner-zone">
              <input type="file" id="banner-input" accept="image/*,.gif">
              <div class="upload-zone-icon">🖼️</div>
              <p>Banner yükle</p>
              <p class="hint">Fotoğraf veya GIF · Maks. 10 MB</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function setupProfileEvents(user) {
  const alertBox = document.getElementById('profile-alert');

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const updated = await api('/users/profile', {
        method: 'PUT',
        body: JSON.stringify({
          display_name: document.getElementById('display-name').value,
          bio: document.getElementById('bio').value,
          theme_color: document.getElementById('theme-color').value,
        }),
      });
      const current = getUser();
      setAuth(getToken(), { ...current, display_name: updated.display_name });
      showAlert(alertBox, 'Profil güncellendi!', 'success');
      await loadProfile();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });

  document.querySelectorAll('.color-swatch').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      document.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('active'));
      swatch.classList.add('active');
      document.getElementById('theme-color').value = swatch.dataset.color;
    });
  });

  setupUpload('avatar-zone', 'avatar-input', '/users/avatar', 'avatar', alertBox);
  setupUpload('banner-zone', 'banner-input', '/users/banner', 'banner', alertBox);
}

function setupUpload(zoneId, inputId, endpoint, field, alertBox) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    if (!input.files[0]) return;
    const formData = new FormData();
    formData.append(field === 'avatar' ? 'avatar' : 'banner', input.files[0]);
    try {
      await api(endpoint, { method: 'POST', body: formData });
      showAlert(alertBox, 'Yüklendi!', 'success');
      await loadProfile();
    } catch (err) {
      showAlert(alertBox, err.message);
    }
  });
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}
