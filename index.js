import express from "express";
import { Server as SocketIoServer } from "socket.io";
import http from "http";
import mongoose from "mongoose";
import dotenv from "dotenv";
import Room from "./models/room.js";
import Player from "./models/player.js";

dotenv.config();
const app = express();
const port = process.env.PORT || 3000;
const httpServer = http.createServer(app);

const io = new SocketIoServer(httpServer);

mongoose
  .connect(
    process.env.MONGO_DB_URI || "REDACTED_MONGODB_URI",
  )
  .then(() => {
    console.log("Connection success to DB");
  })
  .catch((e) => {
    console.log("Error connectiong to DB", e);
  });

io.on("connection", (socket) => {
  socket.on("createRoom", async ({ nickname }) => {
    try {
      let room = new Room();

      let player = {
        socketID: socket.id,
        nickname,
        playerType: "X",
      };

      room.players.push(player);
      room.turn = player;

      room = await room.save();

      const roomId = room._id.toString();

      socket.join(roomId);

      io.to(roomId).emit("createRoomSuccess", room);
    } catch (error) {
      console.log(error);
    }
  });

  socket.on("joinRoom", async ({ nickname, roomId }) => {
    try {
      // CHECK VALID ROOM ID!
      if (!roomId.match(/^[0-9a-fA-F]{24}$/)) {
        socket.emit("errorOccurred", "Please enter a valid room ID.");
        return;
      }

      let room = await Room.findById(roomId);
      if (!room._id) {
        socket.emit("errorOccurred", "Unable to find the room.");
        return;
      }

      if (room.isJoin) {
        let player = {
          nickname,
          socketID: socket.id,
          playerType: "O",
        };
        socket.join(roomId);
        room.players.push(player);
        room.isJoin = false;

        await room.save();

        io.to(roomId).emit("joinRoomSuccess", room);
        io.to(roomId).emit("updatePlayers", room.players);
        io.to(roomId).emit("updateRoom", room);
      } else {
        socket.emit(
          "errorOccurred",
          "The game is in progress, try again later.",
        );
        return;
      }
    } catch (error) {
      console(error);
    }
  });

  socket.on("tap", async ({ index, roomId }) => {
    try {
      // CHECK VALID ROOM ID!
      if (!roomId.match(/^[0-9a-fA-F]{24}$/)) {
        socket.emit("errorOccurred", "Please enter a valid room ID.");
        return;
      }

      let room = await Room.findById(roomId);
      if (!room._id) {
        socket.emit("errorOccurred", "Unable to find the room.");
        return;
      }

      let choice = room.turn.playerType;
      console.log("CURRENT CHOICE --", choice);
      let currentTurnIndex = room.turnIndex;
      let nextTurnedUser = room.players.filter(
        (player) => player.playerType !== choice,
      )[0];
      let currentTurnedUser = room.players.filter(
        (player) => player.playerType === choice,
      )[0];

      room.turnIndex = currentTurnIndex === 1 ? 0 : 1;
      room.playerType = nextTurnedUser.playerType;
      room.turn = nextTurnedUser;

      room = await room.save();

      console.log({
        index,
        choice,
        room,
        nextTurnedUserType: nextTurnedUser.playerType,
      });

      io.to(roomId).emit("tapped", {
        index,
        room,
        choice: choice,
      });
    } catch (error) {
      console.log(error);
    }
  });

  socket.on("winner", async ({ winnerSocketId, roomId }) => {
    try {
      // CHECK VALID ROOM ID!
      if (!roomId.match(/^[0-9a-fA-F]{24}$/)) {
        socket.emit("errorOccurred", "Please enter a valid room ID.");
        return;
      }

      let room = await Room.findById(roomId);
      if (!room._id) {
        socket.emit("errorOccurred", "Unable to find the room.");
        return;
      }

      let player = room.players.find(
        (player) => player.socketID === winnerSocketId,
      );

      player.points += 1;
      room = await room.save();

      if (player.points >= room.maxRounds) {
        io.to(roomId).emit("endGame", player);
      } else {
        io.to(roomId).emit("pointIncrease", player);
      }
    } catch (error) {
      console.log(error);
    }
  });

  console.log("connected to socket");
});

app.use(express.json());

httpServer.listen(port, "0.0.0.0", () => {
  console.log("Server listening @", port);
});
