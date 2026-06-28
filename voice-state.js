const rooms = new Map();

function roomKey(roomId) {
  return Number(roomId);
}

function addMember(roomId, socketId, info) {
  const id = roomKey(roomId);
  if (!rooms.has(id)) rooms.set(id, new Map());
  rooms.get(id).set(socketId, { ...info, socketId });
  return rooms.get(id).size;
}

function removeMember(roomId, socketId) {
  const id = roomKey(roomId);
  const room = rooms.get(id);
  if (!room) return 0;
  room.delete(socketId);
  if (room.size === 0) rooms.delete(id);
  return room.size;
}

function getMembers(roomId) {
  const room = rooms.get(roomKey(roomId));
  return room ? Array.from(room.values()) : [];
}

function getMemberCount(roomId) {
  const room = rooms.get(roomKey(roomId));
  return room ? room.size : 0;
}

function isActive(roomId) {
  return getMemberCount(roomId) > 0;
}

function getActiveRoomIds() {
  return Array.from(rooms.keys());
}

module.exports = {
  addMember,
  removeMember,
  getMembers,
  getMemberCount,
  isActive,
  getActiveRoomIds,
};
