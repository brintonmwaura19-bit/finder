
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "*",
    methods: ["GET", "POST"]
  },
  maxHttpBufferSize: 100000
});

const rooms = new Map();

app.get("/", (req, res) => {
  res.send("FINDER calling server is running!");
});

io.on("connection", (socket) => {

  socket.on("create-room", (callback) => {
    const roomId = crypto.randomBytes(4).toString("hex");

    rooms.set(roomId, new Set([socket.id]));
    socket.join(roomId);

    callback({ success: true, roomId });
  });

  socket.on("join-room", (roomId, callback) => {
    roomId = String(roomId || "").toLowerCase();

    if (!/^[a-f0-9]{8}$/.test(roomId)) {
      return callback({ success: false, error: "Invalid room code" });
    }

    const room = rooms.get(roomId);

    if (!room) {
      return callback({ success: false, error: "Room not found" });
    }

    if (room.size >= 2) {
      return callback({ success: false, error: "Room is full" });
    }

    room.add(socket.id);
    socket.join(roomId);

    callback({ success: true, roomId });

    socket.to(roomId).emit("peer-joined");
  });

  ["offer", "answer", "ice-candidate"].forEach(event => {
    socket.on(event, (data) => {
      const roomId = String(data?.roomId || "");
      const room = rooms.get(roomId);

      if (!room || !room.has(socket.id)) return;

      socket.to(roomId).emit(event, data.payload);
    });
  });

  socket.on("leave-room", (roomId) => {
    leaveRoom(socket, roomId);
  });

  socket.on("disconnect", () => {
    for (const roomId of rooms.keys()) {
      leaveRoom(socket, roomId);
    }
  });

});

function leaveRoom(socket, roomId) {
  const room = rooms.get(roomId);
  if (!room || !room.has(socket.id)) return;

  room.delete(socket.id);
  socket.leave(roomId);

  socket.to(roomId).emit("peer-left");

  if (room.size === 0) {
    rooms.delete(roomId);
  }
}

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`FINDER server running on port ${PORT}`);
});
