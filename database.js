const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { DATA_FILE } = require('./config');

const DB_PATH = DATA_FILE;

function load() {
  if (!fs.existsSync(DB_PATH)) {
    return { users: [], posts: [], comments: [], voice_rooms: [], _nextId: { users: 1, posts: 1, comments: 1, voice_rooms: 1 } };
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function save(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

let data = load();

const db = {
  _data: data,
  _save() { save(this._data); },

  nextId(table) {
    const id = this._data._nextId[table]++;
    this._save();
    return id;
  },

  getUsers() { return this._data.users; },
  getPosts() { return this._data.posts; },
  getComments() { return this._data.comments; },
  getVoiceRooms() { return this._data.voice_rooms; },

  findUser(query) {
    if (query.id) return this._data.users.find((u) => u.id === query.id);
    if (query.username) return this._data.users.find((u) => u.username === query.username || u.email === query.username);
    return null;
  },

  insertUser(user) {
    const id = this.nextId('users');
    const record = { id, ...user, created_at: new Date().toISOString() };
    this._data.users.push(record);
    this._save();
    return { lastInsertRowid: id };
  },

  updateUser(id, fields) {
    const idx = this._data.users.findIndex((u) => u.id === id);
    if (idx === -1) return;
    Object.assign(this._data.users[idx], fields);
    this._save();
  },

  deleteUser(id) {
    this._data.users = this._data.users.filter((u) => u.id !== id);
    this._data.posts = this._data.posts.filter((p) => p.user_id !== id);
    this._data.comments = this._data.comments.filter((c) => c.user_id !== id);
    this._save();
  },

  insertPost(post) {
    const id = this.nextId('posts');
    const record = { id, ...post, created_at: new Date().toISOString() };
    this._data.posts.push(record);
    this._save();
    return { lastInsertRowid: id };
  },

  findPost(id) {
    return this._data.posts.find((p) => p.id === id);
  },

  deletePost(id) {
    this._data.posts = this._data.posts.filter((p) => p.id !== id);
    this._data.comments = this._data.comments.filter((c) => c.post_id !== id);
    this._save();
  },

  insertComment(comment) {
    const id = this.nextId('comments');
    const record = { id, ...comment, created_at: new Date().toISOString() };
    this._data.comments.push(record);
    this._save();
    return { lastInsertRowid: id };
  },

  findComment(id) {
    return this._data.comments.find((c) => c.id === id);
  },

  deleteComment(id) {
    this._data.comments = this._data.comments.filter((c) => c.id !== id);
    this._save();
  },

  insertVoiceRoom(room) {
    const id = this.nextId('voice_rooms');
    const record = { id, ...room, created_at: new Date().toISOString() };
    this._data.voice_rooms.push(record);
    this._save();
    return { lastInsertRowid: id };
  },

  findVoiceRoom(id) {
    return this._data.voice_rooms.find((r) => r.id === id);
  },

  deleteVoiceRoom(id) {
    this._data.voice_rooms = this._data.voice_rooms.filter((r) => r.id !== id);
    this._save();
  },
};

const adminExists = db.getUsers().find((u) => u.username === 'admin');
if (!adminExists) {
  db.insertUser({
    username: 'admin',
    email: 'admin@forum.local',
    password_hash: bcrypt.hashSync('admin123', 10),
    role: 'admin',
    display_name: 'Yönetici',
    bio: '',
    avatar: null,
    banner: null,
    theme_color: '#6c5ce7',
    is_banned: 0,
  });
  console.log('Varsayılan admin oluşturuldu: admin / admin123');
}

module.exports = db;
