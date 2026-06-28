document.addEventListener('DOMContentLoaded', async () => {
  if (!isLoggedIn()) {
    window.location.href = '/login.html';
    return;
  }
  const user = getUser();
  if (user.role !== 'admin') {
    window.location.href = '/';
    return;
  }
  await loadStats();
  await loadUsers();
});

async function loadStats() {
  try {
    const stats = await api('/admin/stats');
    document.getElementById('stats-grid').innerHTML = `
      <div class="stat-card"><div class="stat-number">${stats.users}</div><div class="stat-label">Kullanıcı</div></div>
      <div class="stat-card"><div class="stat-number">${stats.posts}</div><div class="stat-label">Gönderi</div></div>
      <div class="stat-card"><div class="stat-number">${stats.comments}</div><div class="stat-label">Yorum</div></div>
      <div class="stat-card"><div class="stat-number">${stats.banned}</div><div class="stat-label">Engelli</div></div>
    `;
  } catch (err) {
    showAlert(document.getElementById('admin-alert'), err.message);
  }
}

async function loadUsers() {
  try {
    const users = await api('/admin/users');
    const tbody = document.getElementById('users-table');
    tbody.innerHTML = users.map((u) => `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            ${avatarHtml(u, 'avatar-sm')}
            <span>${u.display_name || u.username}</span>
          </div>
        </td>
        <td style="color:var(--text-muted);font-size:0.85rem">${u.email}</td>
        <td><span class="badge badge-${u.role}">${u.role}</span></td>
        <td>${u.post_count}</td>
        <td>${u.is_banned ? '<span class="badge badge-banned">Engelli</span>' : '<span style="color:var(--success)">Aktif</span>'}</td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${u.role !== 'admin' ? `
              <button class="btn btn-sm ${u.is_banned ? 'btn-success' : 'btn-danger'} btn-ban"
                data-id="${u.id}" data-banned="${!u.is_banned}">${u.is_banned ? 'Aç' : 'Engelle'}</button>
              <button class="btn btn-secondary btn-sm btn-role" data-id="${u.id}" data-role="${u.role === 'admin' ? 'user' : 'admin'}">
                ${u.role === 'admin' ? 'User Yap' : 'Admin Yap'}
              </button>
              <button class="btn btn-danger btn-sm btn-delete-user" data-id="${u.id}">Sil</button>
            ` : '<span style="color:var(--text-muted);font-size:0.8rem">—</span>'}
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-ban').forEach((btn) => {
      btn.addEventListener('click', () => toggleBan(Number(btn.dataset.id), btn.dataset.banned === 'true'));
    });
    tbody.querySelectorAll('.btn-role').forEach((btn) => {
      btn.addEventListener('click', () => toggleRole(Number(btn.dataset.id), btn.dataset.role));
    });
    tbody.querySelectorAll('.btn-delete-user').forEach((btn) => {
      btn.addEventListener('click', () => deleteUser(Number(btn.dataset.id)));
    });
  } catch (err) {
    showAlert(document.getElementById('admin-alert'), err.message);
  }
}

async function toggleBan(id, banned) {
  try {
    await api(`/admin/users/${id}/ban`, { method: 'PUT', body: JSON.stringify({ banned }) });
    await loadUsers();
    await loadStats();
  } catch (err) {
    showAlert(document.getElementById('admin-alert'), err.message);
  }
}

async function toggleRole(id, role) {
  try {
    await api(`/admin/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role }) });
    await loadUsers();
  } catch (err) {
    showAlert(document.getElementById('admin-alert'), err.message);
  }
}

async function deleteUser(id) {
  if (!confirm('Bu kullanıcıyı silmek istediğinize emin misiniz?')) return;
  try {
    await api(`/admin/users/${id}`, { method: 'DELETE' });
    await loadUsers();
    await loadStats();
  } catch (err) {
    showAlert(document.getElementById('admin-alert'), err.message);
  }
}
