const { randomBytes } = require("node:crypto");
const { createLiveMatch, snapshot, play } = require("./live-match");

function createLobby({ now = Date.now, timeout = 20000, recordWin } = {}) {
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
      // A player who forfeited no longer checks in, so only watch the other one.
      if (room.members.some(member => member !== room.forfeit && time - member.seen >= timeout)) {
        close(room, room.battle?.match.finished ? "The completed room closed." :
          room.battle ? "Match disrupted. No win or loss was recorded." :
            "Connection lost. Create or join another room.");
      }
    }
    for (const [id, member] of memberships) {
      if (!member.room && time - member.seen >= timeout * 2) memberships.delete(id);
    }
  }

  // Award a forfeit only once the opponent checks in, so a disconnected
  // player is never credited with a win.
  function settle(member) {
    const room = member?.room;
    if (!room?.forfeit || member === room.forfeit) return;
    recordWin(member.id, room.battle.id);
    close(room, room.forfeit.username + " forfeited. You won and earned credits.");
  }

  function status(id) {
    sweep();
    settle(memberships.get(id));
    const member = memberships.get(id);
    if (!member) return { room: null };
    if (!member.room) return { room: null, reason: member.reason };
    member.seen = now();
    const { code, members, battle } = member.room;
    const playerIndex = members.indexOf(member);
    const opponent = members[1 - playerIndex];
    return {
      room: {
        code,
        players: members.map(entry => entry.username),
        readyPlayers: members.filter(entry => entry.ready).map(entry => entry.username),
        youReady: member.ready,
        bothReady: members.length === 2 && members.every(entry => entry.ready),
        battle: battle ? {
          ...snapshot(battle, playerIndex),
          opponentBack: opponent.cardBack,
          opponentFoil: opponent.foilBack
        } : null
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

    const member = {
      room,
      id: player.id,
      username: player.username,
      seen: now(),
      ready: false,
      cardBack: player.cardBack === "navy" ? "navy" : "copper",
      foilBack: player.inventory?.some(item => item.id === "foil-back" && item.enabled) ?? false
    };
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
    const { room } = member;
    if (!room.battle) {
      member.ready = ready;
      if (room.members.every(entry => entry.ready)) room.battle = createLiveMatch();
    }
    return status(id);
  }

  function move(id, selection) {
    sweep();
    if (memberships.get(id)?.room?.forfeit) return status(id);
    const member = memberships.get(id);
    const room = member?.room;
    if (!room?.battle) return { error: "This match is no longer active." };
    const result = play(room.battle, room.members.indexOf(member), selection,
      (winner, matchId) => recordWin(room.members[winner].id, matchId));
    return result.error ? result : status(id);
  }

  function leave(id) {
    sweep();
    settle(memberships.get(id));
    const member = memberships.get(id);
    const room = member?.room;
    let forfeited = false;
    if (room?.battle && !room.battle.match.finished) {
      room.forfeit = member;
      forfeited = true;
    } else if (room?.battle) {
      const other = room.members.find(entry => entry !== member);
      const result = snapshot(room.battle, room.members.indexOf(other));
      const outcome = result.winner === "draw" ? "The match was a draw." :
        result.winner === "player1" ? "You won and earned credits." : "You lost the match.";
      close(room, outcome);
    } else if (room) {
      close(room, member.username + " left the lobby.");
    }
    memberships.delete(id);
    return forfeited ? { room: null, forfeited } : { room: null };
  }

  return { enter, status, setReady, move, leave };
}

module.exports = { createLobby };
