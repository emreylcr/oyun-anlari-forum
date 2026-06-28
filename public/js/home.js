let selectedMedia = null;

document.addEventListener('DOMContentLoaded', async () => {
  if (isLoggedIn()) {
    document.getElementById('create-post-section').classList.remove('hidden');
  } else {
    document.getElementById('login-prompt').classList.remove('hidden');
  }

  setupPostForm();
  await loadPosts();
  if (typeof loadVoiceRooms === 'function') loadVoiceRooms();
});

function setupPostForm() {
  const zone = document.getElementById('post-upload-zone');
  const input = document.getElementById('post-media');
  if (!zone) return;

  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    if (input.files[0]) previewMedia(input.files[0]);
  });

  document.getElementById('create-post-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('post-title').value;
    const content = document.getElementById('post-content').value;
    const formData = new FormData();
    formData.append('title', title);
    formData.append('content', content);
    if (selectedMedia) formData.append('media', selectedMedia);

    const submitBtn = document.getElementById('post-submit-btn');
    const progressWrap = document.getElementById('upload-progress');
    const progressBar = document.getElementById('upload-progress-bar');
    const progressText = document.getElementById('upload-progress-text');
    const progressPct = document.getElementById('upload-progress-pct');

    submitBtn.disabled = true;
    progressWrap.classList.remove('hidden', 'is-processing');
    progressBar.style.width = '0%';
    progressPct.textContent = '0%';
    progressText.textContent = selectedMedia
      ? `Yükleniyor... (${formatFileSize(selectedMedia.size)})`
      : 'Gönderiliyor...';

    try {
      await apiUpload('/posts', formData, (pct, loaded, total) => {
        progressBar.style.width = `${pct}%`;
        progressPct.textContent = `${pct}%`;
        if (selectedMedia && total) {
          progressText.textContent = `Yükleniyor... ${formatFileSize(loaded)} / ${formatFileSize(total)}`;
        } else {
          progressText.textContent = pct < 100 ? 'Gönderiliyor...' : 'İşleniyor...';
        }
        if (pct >= 100) {
          progressWrap.classList.add('is-processing');
          progressText.textContent = 'Sunucuda işleniyor...';
        }
      });

      progressWrap.classList.remove('is-processing');
      progressBar.style.width = '100%';
      progressPct.textContent = '100%';
      progressText.textContent = 'Yayınlandı!';

      document.getElementById('create-post-form').reset();
      document.getElementById('post-preview').classList.add('hidden');
      selectedMedia = null;
      await loadPosts();

      setTimeout(() => progressWrap.classList.add('hidden'), 1500);
    } catch (err) {
      progressWrap.classList.remove('is-processing');
      progressText.textContent = 'Hata oluştu';
      alert(err.message);
      setTimeout(() => progressWrap.classList.add('hidden'), 2000);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function previewMedia(file) {
  selectedMedia = file;
  const preview = document.getElementById('post-preview');
  preview.classList.remove('hidden');
  const url = URL.createObjectURL(file);
  const sizeLabel = formatFileSize(file.size);
  const typeLabel = file.type.startsWith('video/') ? 'Video' : 'Görsel';
  if (file.type.startsWith('video/')) {
    preview.innerHTML = `
      <div class="preview-file-info">${typeLabel} · ${sizeLabel}</div>
      <video src="${url}" controls style="max-width:100%;border-radius:8px;margin-top:8px"></video>`;
  } else {
    preview.innerHTML = `
      <div class="preview-file-info">${typeLabel} · ${sizeLabel}</div>
      <img src="${url}" style="max-width:100%;border-radius:8px;margin-top:8px">`;
  }
}

async function loadPosts() {
  const feed = document.getElementById('posts-feed');
  const loading = document.getElementById('feed-loading');
  try {
    const posts = await api('/posts');
    loading.style.display = 'none';
    if (posts.length === 0) {
      feed.innerHTML = `
        <div class="card empty-state">
          <div class="empty-state-icon">🎮</div>
          <h3>Henüz paylaşım yok</h3>
          <p>İlk oyun anını sen paylaş ve topluluğu başlat!</p>
        </div>`;
      return;
    }
    feed.innerHTML = posts.map(renderPostCard).join('');
    feed.querySelectorAll('.toggle-comments').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        togglePostComments(btn.dataset.postId);
      });
    });
    feed.querySelectorAll('.post-comments-inline').forEach((section) => {
      setupCommentForms(section);
    });
    feed.querySelectorAll('.btn-delete-post').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        deletePost(Number(btn.dataset.postId), async () => {
          document.getElementById(`post-card-${btn.dataset.postId}`)?.remove();
          const feed = document.getElementById('posts-feed');
          if (feed && !feed.querySelector('.post-card')) {
            await loadPosts();
          }
        });
      });
    });
  } catch {
    loading.textContent = 'Gönderiler yüklenemedi';
  }
}

function renderPostCard(post) {
  const user = { username: post.username, display_name: post.display_name, avatar: post.avatar };
  const deleteBtn = canDeletePost(post)
    ? `<button type="button" class="post-delete-btn btn-delete-post" data-post-id="${post.id}" title="Paylaşımı sil">🗑️ Sil</button>`
    : '';
  let mediaHtml = '';
  if (post.media_path) {
    const badge = post.media_type === 'video' ? 'Video' : 'Görsel';
    const media = post.media_type === 'video'
      ? `<video src="${post.media_path}" class="post-media" controls></video>`
      : `<img src="${post.media_path}" class="post-media" alt="${post.title}">`;
    mediaHtml = `<div class="post-media-wrap"><span class="media-badge">${badge}</span>${media}</div>`;
  }
  return `
    <article class="post-card" id="post-card-${post.id}">
      <div class="post-header">
        ${avatarHtml(user)}
        <div class="post-header-info">
          <div class="post-author">${post.display_name || post.username}</div>
          <div class="post-date">${formatDate(post.created_at)}</div>
        </div>
        ${deleteBtn}
      </div>
      ${mediaHtml}
      <div class="post-body">
        <div class="post-title">${escapeHtml(post.title)}</div>
        <div class="post-content">${escapeHtml(post.content)}</div>
      </div>
      <div class="post-footer">
        <a href="#" class="post-action toggle-comments" data-post-id="${post.id}">💬 ${post.comment_count || 0} yorum</a>
        <a href="/post.html?id=${post.id}" class="post-action">↗ Detay</a>
      </div>
      <div class="post-comments-inline" id="post-comments-${post.id}">
        <div class="comments-list" id="comments-list-${post.id}"></div>
        ${commentFormHtml(post.id)}
      </div>
    </article>
  `;
}
