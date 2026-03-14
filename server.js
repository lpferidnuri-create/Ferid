const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.get('/', (req, res) => res.send('🐾 Paw Kitchen Server işləyir!'));

// Rooms
const rooms = {};

function genCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

io.on('connection', (socket) => {
  console.log('Qoşuldu:', socket.id);

  // HOST - oda yarat
  socket.on('createRoom', ({ charIdx }) => {
    const code = genCode();
    rooms[code] = {
      code,
      host: socket.id,
      guest: null,
      hostChar: charIdx,
      guestChar: 0,
      state: 'waiting',
      gameState: null,
    };
    socket.join(code);
    socket.roomCode = code;
    socket.role = 'host';
    socket.emit('roomCreated', { code });
    console.log('Oda yaradıldı:', code);
  });

  // GUEST - oda qoşul
  socket.on('joinRoom', ({ code, charIdx }) => {
    const room = rooms[code];
    if (!room) { socket.emit('error', 'Oda tapılmadı!'); return; }
    if (room.guest) { socket.emit('error', 'Oda doludur!'); return; }
    room.guest = socket.id;
    room.guestChar = charIdx;
    socket.join(code);
    socket.roomCode = code;
    socket.role = 'guest';
    socket.emit('joinedRoom', { code, hostChar: room.hostChar });
    // hosta xəbər ver
    io.to(room.host).emit('guestJoined', { guestChar: charIdx });
    console.log('Qonaq qoşuldu:', code);
  });

  // Xarakter seçimi yeniləmə
  socket.on('updateChar', ({ charIdx }) => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    if (socket.role === 'host') room.hostChar = charIdx;
    else room.guestChar = charIdx;
    io.to(code).emit('charUpdated', {
      hostChar: room.hostChar,
      guestChar: room.guestChar,
    });
  });

  // Hər ikisi hazır → oyun başla
  socket.on('playerReady', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    if (socket.role === 'host') room.hostReady = true;
    else room.guestReady = true;
    if (room.hostReady && room.guestReady) {
      room.state = 'playing';
      io.to(code).emit('gameStart', {
        hostChar: room.hostChar,
        guestChar: room.guestChar,
      });
    }
  });

  // Oyunçu hərəkəti
  socket.on('playerMove', (data) => {
    const code = socket.roomCode;
    if (!code) return;
    // digər oyunçuya göndər
    socket.to(code).emit('remoteMove', {
      pid: socket.role === 'host' ? 0 : 1,
      x: data.x, y: data.y, carry: data.carry,
    });
  });

  // Oyunçu əməliyyatı
  socket.on('playerAction', (data) => {
    const code = socket.roomCode;
    if (!code) return;
    socket.to(code).emit('remoteAction', {
      pid: socket.role === 'host' ? 0 : 1,
      ...data,
    });
  });

  // Host oyun state-ini göndərir (hər 150ms)
  socket.on('syncState', (state) => {
    const code = socket.roomCode;
    if (!code || socket.role !== 'host') return;
    socket.to(code).emit('stateUpdate', state);
  });

  // Gün bitti
  socket.on('dayEnd', (result) => {
    const code = socket.roomCode;
    if (!code) return;
    socket.to(code).emit('dayEnded', result);
  });

  // Oyun bitti
  socket.on('gameOver', (result) => {
    const code = socket.roomCode;
    if (!code) return;
    socket.to(code).emit('gameOver', result);
  });

  // Yenidən oyna
  socket.on('restartDay', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    room.hostReady = false;
    room.guestReady = false;
    room.state = 'waiting';
    io.to(code).emit('dayRestart');
  });

  // Ayrıldı
  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;
    socket.to(code).emit('partnerLeft');
    delete rooms[code];
    console.log('Ayrıldı, oda silindi:', code);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🐾 Server port ${PORT}-də işləyir`));
