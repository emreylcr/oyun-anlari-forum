let currentPostId = null;

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  currentPostId = params.get('id');
  if (!currentPostId) {
    window.location.href = '/';
    return;
  }
  await loadPost();
  await loadComments();
});

async function loadPost() {
  const container = document.getElementById('post-detail');
  const loading = document.getElementById('post-loading');
  try {
    const post = await api(`/posts/${currentPostId}`);
    loading.style.display = 'none';
    const user = { username: post.username, display_name: post.display_name, avatar: post.avatar };
    const deleteBtn = canDeletePost(post)
      ? `<button type="button" class="post-delete-btn" id="btn-delete-post" title="Paylaşımı sil">🗑️ Sil</button>`
      : '';
    let mediaHtml = '';
    if (post.media_path) {
      const badge = post.media_type === 'video' ? 'Video' : 'Görsel';
      const media = post.media_type === 'video'
        ? `<video src="${post.media_path}" class="post-media" controls></video>`
        : `<img src="${post.media_path}" class="post-media" alt="${post.title}">`;
      mediaHtml = `<div class="post-media-wrap"><span class="media-badge">${badge}</span>${media}</div>`;
    }
    container.innerHTML = `
      <article class="post-card">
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
        <div class="comments-section">
          <div class="card-title">
            <div class="card-icon">💬</div>
            Yorumlar
          </div>
          <div id="comments-list-${currentPostId}"></div>
          <div id="comment-form-wrap">${commentFormHtml(currentPostId)}</div>
        </div>
      </article>
    `;
    setupCommentForms(document.getElementById('comment-form-wrap'));
    document.getElementById('btn-delete-post')?.addEventListener('click', () => {
      deletePost(currentPostId, () => { window.location.href = '/'; });
    });
  } catch {
    loading.textContent = 'Gönderi bulunamadı';
  }
}

async function loadComments() {
  await refreshComments(currentPostId);
}
