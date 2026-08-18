import { WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';

const connectionUsers = new Map(); // ws -> { userId, username, spaceId }
const spaceRooms = new Map(); // spaceId -> Set<ws>

export function attachWs(server, db) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname;

    if (path === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const token = url.searchParams.get('token') || '';
    const spaceId = url.searchParams.get('spaceId') || '';

    if (!token || !spaceId) {
      ws.code = 4001;
      ws.close();
      return;
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      ws.code = 4001;
      ws.close();
      return;
    }

    const userId = payload.sub;

    // Check if user is a member of the space
    const member = db.prepare('SELECT role FROM space_members WHERE space_id = ? AND user_id = ?').get(spaceId, userId);
    if (!member) {
      ws.code = 4001;
      ws.close();
      return;
    }

    // If same user+space already connected, close the old one
    const existingKey = `${userId}:${spaceId}`;
    const existingWs = connectionUsers.get(existingKey);
    if (existingWs && existingWs !== ws && existingWs.readyState === existingWs.OPEN) {
      existingWs.close();
    }

    // Store connection info
    connectionUsers.set(ws, { userId, username: payload.username, spaceId });
    spaceRooms.set(spaceId, (spaceRooms.get(spaceId) || new Set()).add(ws));

    // Send joined event with current online users
    broadcastJoined(spaceId);

    // Broadcast presence update
    broadcastPresence(spaceId);

    ws.on('message', (data) => {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      handleMessage(ws, message, spaceId, userId);
    });

    ws.on('close', () => {
      cleanupConnection(ws, spaceId);
    });
  });

  return wss;
}

function cleanupConnection(ws, spaceId) {
  connectionUsers.delete(ws);
  const room = spaceRooms.get(spaceId);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      spaceRooms.delete(spaceId);
    } else {
      broadcastPresence(spaceId);
    }
  }
}

function handleMessage(ws, message, spaceId, userId) {
  const { type } = message;

  if (type === 'join') {
    broadcastJoined(spaceId);
    broadcastPresence(spaceId);
  } else if (type === 'edit') {
    const { docId, content, title } = message;
    const senderInfo = connectionUsers.get(ws);
    const by = senderInfo ? { id: senderInfo.userId, username: senderInfo.username } : { id: userId, username: 'unknown' };
    broadcastDoc(spaceId, { type: 'doc', docId, content, title, by }, ws);
  } else if (type === 'ping') {
    ws.send(JSON.stringify({ type: 'pong' }));
  }
}

function broadcastJoined(spaceId) {
  const users = [];
  for (const [ws, info] of connectionUsers) {
    if (info.spaceId === spaceId && ws.readyState === ws.OPEN) {
      users.push({ id: info.userId, username: info.username });
    }
  }
  const msg = JSON.stringify({ type: 'joined', users });
  const room = spaceRooms.get(spaceId);
  if (room) {
    for (const r of room) {
      if (r.readyState === r.OPEN) {
        r.send(msg);
      }
    }
  }
}

function broadcastPresence(spaceId) {
  const users = [];
  for (const [ws, info] of connectionUsers) {
    if (info.spaceId === spaceId && ws.readyState === ws.OPEN) {
      users.push({ id: info.userId, username: info.username });
    }
  }
  const msg = JSON.stringify({ type: 'presence', users });
  const room = spaceRooms.get(spaceId);
  if (room) {
    for (const r of room) {
      if (r.readyState === r.OPEN) {
        r.send(msg);
      }
    }
  }
}

function broadcastDoc(spaceId, message, senderWs) {
  const room = spaceRooms.get(spaceId);
  if (room) {
    for (const r of room) {
      if (r.readyState === r.OPEN && r !== senderWs) {
        r.send(JSON.stringify(message));
      }
    }
  }
}