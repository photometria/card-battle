const { randomBytes } = require("node:crypto");

function createLobby({ now = Date.now, timeout = 20000 } = {}) {
  const rooms = new Map();
  const memberships = new Map();

  function close(room, reason) {
    rooms.delete(room.code);
    for (const member of room.members) {
      member.room = null;
      member.reason = reason;
    }
  }

  function sweep() {
    const time = now();
    for (const room of rooms.values()) {
      if (room.members.some(member => time - member.seen >= timeout)) {
        close(room, "Connection lost. Create or join another room.");
      }
    }
    for (const [id, member] of memberships) {
      if (!member.room && time - member.seen >= timeout * 2) memberships.delete(id);
    }
  }

  function status(id) {
    sweep();
    const member = memberships.get(id);
    if (!member) return { room: null };
    if (!member.room) return { room: null, reason: member.reason };
    member.seen = now();
    const { code, members } = member.room;
    return {
      room: {
        code,
        players: members.map(entry => entry.username),
        readyPlayers: members.filter(entry => entry.ready).map(entry => entry.username),
        youReady: member.ready,
        bothReady: members.length === 2 && members.every(entry => entry.ready)
      }
    };
  }

  function enter(player, code) {
    sweep();
    if (memberships.get(player.id)?.room) return { error: "Leave your current room first." };
    let room;
    if (code === undefined) {
      do {
        code = randomBytes(4).toString("hex").toUpperCase();
      } while (rooms.has(code));
      room = { code, members: [] };
      rooms.set(code, room);
    } else {
      room = rooms.get(code);
      if (!room) return { error: "Room code was not found." };
      if (room.members.length === 2) return { error: "That room is full." };
    }

    const member = { room, username: player.username, seen: now(), ready: false };
    memberships.set(player.id, member);
    room.members.push(member);
    return status(player.id);
  }

  function setReady(id, code, ready) {
    sweep();
    const member = memberships.get(id);
    if (!member?.room || member.room.code !== code) {
      return { error: "This room is no longer active." };
    }
    if (member.room.members.length !== 2) {
      return { error: "Wait for a second player before readying up." };
    }
    member.ready = ready;
    return status(id);
  }

  function leave(id) {
    sweep();
    const member = memberships.get(id);
    if (member?.room) close(member.room, member.username + " left the lobby.");
    memberships.delete(id);
    return { room: null };
  }

  return { enter, status, setReady, leave };
}

module.exports = { createLobby };
