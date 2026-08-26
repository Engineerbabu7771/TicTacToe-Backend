# 🎮 Real-Time Multiplayer Tic-Tac-Toe Backend Engine

> **High-Performance Node.js, Express, Socket.IO, and MongoDB Backend for Flutter Mobile Client**

Welcome to the official backend repository for the **Real-Time Multiplayer Tic-Tac-Toe** application. This server acts as the centralized game coordinator, maintaining state synchronization, managing real-time WebSocket communication via **Socket.IO**, validating player turns, updating leaderboard scores, and persisting room states to **MongoDB Atlas**.

---

## 📌 Table of Contents
1. [Architecture & System Overview](#-architecture--system-overview)
2. [Tech Stack & Dependencies ("What, Why, How")](#-tech-stack--dependencies-what-why-how)
3. [Project Directory & File Structure](#-project-directory--file-structure)
4. [Data Models & Database Schemas](#-data-models--database-schemas)
5. [Socket.IO Real-Time Protocol Specification](#-socketio-real-time-protocol-specification)
6. [Comprehensive Codebase Walkthrough](#-comprehensive-codebase-walkthrough)
   - [`index.js` (Server Entrypoint & Event Engine)](#indexjs-server-entrypoint--event-engine)
   - [`models/player.js` (Player Schema)](#modelsplayerjs-player-schema)
   - [`models/room.js` (Room Schema)](#modelsroomjs-room-schema)
7. [Bugs, Security Concerns & Fixes](#-bugs-security-concerns--fixes)
8. [Installation & Local Setup Guide](#-installation--local-setup-guide)
9. [Flutter Frontend Integration Guide](#-flutter-frontend-integration-guide)

---

## 🏗 Architecture & System Overview

The architecture follows an **Event-Driven Real-Time Server Pattern**. Instead of traditional stateless REST HTTP APIs, this backend maintains persistent full-duplex TCP WebSocket connections with Flutter clients.

```mermaid
sequenceDiagram
    autonumber
    actor Player1 as Player X (Host / Flutter App)
    actor Player2 as Player O (Guest / Flutter App)
    participant Server as Node.js Socket.IO Backend
    participant DB as MongoDB Atlas (TICTACTOE)

    %% Room Creation
    Player1->>Server: emit("createRoom", { nickname: "Awais" })
    Server->>DB: Save new Room & Player(X)
    DB-->>Server: Room Object (_id: 64f...)
    Server->>Player1: join(roomId) & emit("createRoomSuccess", room)

    %% Room Joining
    Player2->>Server: emit("joinRoom", { nickname: "Sarah", roomId: "64f..." })
    Server->>DB: Fetch Room by ID & validate isJoin == true
    Server->>DB: Add Player(O), isJoin = false, save()
    Server->>Player1: emit("joinRoomSuccess", room) & emit("updateRoom", room)
    Server->>Player2: emit("joinRoomSuccess", room) & emit("updateRoom", room)

    %% Game Move (Tap)
    Player1->>Server: emit("tap", { index: 4, roomId: "64f..." })
    Server->>DB: Fetch Room, toggle turnIndex (0 <-> 1), update turn
    Server->>DB: save()
    Server->>Player1: emit("tapped", { index: 4, choice: "X", room })
    Server->>Player2: emit("tapped", { index: 4, choice: "X", room })

    %% Winner Declaration
    Player1->>Server: emit("winner", { winnerSocketId, roomId })
    Server->>DB: Increment player points +1 & save()
    alt points >= maxRounds (6)
        Server->>Player1: emit("endGame", winnerPlayer)
        Server->>Player2: emit("endGame", winnerPlayer)
    else points < maxRounds
        Server->>Player1: emit("pointIncrease", winnerPlayer)
        Server->>Player2: emit("pointIncrease", winnerPlayer)
    end
```

### Key Architectural Highlights
- **Bidirectional WebSockets:** Instantaneous state updates without HTTP polling overhead.
- **Room Isolation:** Socket.IO `socket.join(roomId)` partitions network traffic so moves are broadcast exclusively to participants of that specific match.
- **Sub-Document Embedding:** Mongoose sub-documents (`players` embedded in `Room`) allow atomic updates to game state in a single MongoDB `save()` operation.

---

## 🛠 Tech Stack & Dependencies ("What, Why, How")

Every package in [`package.json`](file:///Users/macbook/FlutterProjects/2-TicTacToe/server/package.json) was deliberately selected for a specific backend responsibility:

| Package | Version | What is it? | Why was it used? | How is it used in the code? |
|---|---|---|---|---|
| **`express`** | `^5.2.1` | Web framework for Node.js | Provides an HTTP server foundation and standard middleware handling. | Used in `index.js` to create the HTTP application and parse JSON requests via `express.json()`. |
| **`socket.io`** | `^4.8.3` | Real-time event-based WebSocket library | Enables full-duplex, low-latency communication between Node.js and Flutter clients with built-in rooms and fallbacks. | Initialized on top of `httpServer`. Controls `createRoom`, `joinRoom`, `tap`, and `winner` events. |
| **`mongoose`** | `^9.9.3` | Object Data Modeling (ODM) library for MongoDB | Simplifies MongoDB database interactions using structured schemas, default values, and type validation. | Defines `playerSchema` and `roomSchema` to manage room persistence and queries. |
| **`dotenv`** | `^17.4.2` | Zero-dependency environment variable loader | Keeps sensitive secrets (database credentials, port numbers) outside of source control. | Invoked via `dotenv.config()` at startup to populate `process.env`. |
| **`http`** | `^0.0.1-security` | Native Node.js HTTP server interface | Required by Socket.IO to attach WebSocket listeners to an underlying HTTP server instance. | `http.createServer(app)` binds Express and Socket.IO together. |
| **`nodemon`** | `^3.1.14` | Utility tool for Node.js development | Automatically restarts the Node server when source files are modified during development. | Executed via `npm run dev` (`nodemon ./index.js`). |

---

## 📁 Project Directory & File Structure

```
server/
├── models/
│   ├── player.js        # Mongoose schema defining player structure & metrics
│   └── room.js          # Mongoose schema defining game room state & embedded players
├── .env                 # Environment secrets (MongoDB URI, Port)
├── .gitignore           # Excludes node_modules and .env from version control
├── index.js             # Main entrypoint: Database connection, Socket listeners, HTTP server
├── package.json         # Project metadata, scripts, and package dependency declarations
└── package-lock.json    # Locked dependency tree for deterministic builds
```

---

## 🗄 Data Models & Database Schemas

### 1. Player Schema (`models/player.js`)
Represents an individual participant within a Tic-Tac-Toe room.

```javascript
import mongoose from "mongoose";

const playerSchema = new mongoose.Schema({
  nickname: {
    type: String,
    trim: true,
  },
  socketID: {
    type: String,
  },
  points: {
    type: Number,
    default: 0,
  },
  playerType: {
    required: true,
    type: String, // 'X' or 'O'
  },
});

export default playerSchema;
```

#### Fields Breakdown:
- `nickname` (`String`): Display name of the player (leading/trailing whitespace trimmed).
- `socketID` (`String`): The unique Socket.IO client ID associated with the active connection.
- `points` (`Number`, default `0`): Cumulative round victories accumulated during the match session.
- `playerType` (`String`, required): Designates symbol assignment: `'X'` for the room creator (host) or `'O'` for the joining player.

---

### 2. Room Schema (`models/room.js`)
Represents a multiplayer game session containing room settings, current game turn, and embedded player sub-documents.

```javascript
import mongoose from "mongoose";
import playerSchema from "./player.js";

const roomSchema = new mongoose.Schema({
  occupancy: {
    type: Number,
    default: 2,
  },
  maxRounds: {
    type: Number,
    default: 6,
  },
  currentRound: {
    required: true,
    type: Number,
    default: 1,
  },
  players: [playerSchema],
  isJoin: {
    type: Boolean,
    default: true,
  },
  turn: playerSchema,
  turnIndex: {
    type: Number,
    default: 0,
  },
});

const roomModel = mongoose.model("Room", roomSchema);
export default roomModel;
```

#### Fields Breakdown:
- `occupancy` (`Number`, default `2`): Maximum allowed players per room.
- `maxRounds` (`Number`, default `6`): Total rounds needed to complete a game match.
- `currentRound` (`Number`, default `1`): Tracks active round sequence.
- `players` (`[playerSchema]`): Array of embedded `playerSchema` sub-documents (Player X and Player O).
- `isJoin` (`Boolean`, default `true`): Flag indicating if the room can accept a second player. Set to `false` once Player O joins.
- `turn` (`playerSchema`): Snapshot of the player whose turn it currently is.
- `turnIndex` (`Number`, default `0`): Index pointer (`0` or `1`) referencing the active player in `players`.

---

## 📡 Socket.IO Real-Time Protocol Specification

The server communicates using custom event names over WebSockets.

### 📥 Client-to-Server Events (Incoming)

#### 1. `createRoom`
- **Payload:** `{ nickname: string }`
- **Behavior:**
  1. Instantiates a new `Room`.
  2. Embeds creator as Player `'X'` with `socket.id`.
  3. Sets `room.turn` to Player `'X'`.
  4. Saves room to MongoDB.
  5. Joins the client to socket channel `room._id.toString()`.
  6. Emits `createRoomSuccess` to the room channel.

#### 2. `joinRoom`
- **Payload:** `{ nickname: string, roomId: string }`
- **Behavior:**
  1. Validates `roomId` against MongoDB 24-character hexadecimal regex `/^[0-9a-fA-F]{24}$/`.
  2. Fetches room from database.
  3. Verifies `isJoin === true`.
  4. Embeds joiner as Player `'O'` with `socket.id`.
  5. Sets `isJoin = false` and saves room.
  6. Joins socket channel `roomId`.
  7. Emits `joinRoomSuccess`, `updatePlayers`, and `updateRoom` to all clients in the room.

#### 3. `tap`
- **Payload:** `{ index: number, roomId: string }`
- **Behavior:**
  1. Validates `roomId`.
  2. Identifies current turn's player choice (`'X'` or `'O'`).
  3. Switches `turnIndex` (`0` $\leftrightarrow$ `1`) and assigns `room.turn` to the opponent.
  4. Saves updated room state to database.
  5. Emits `tapped` with grid index, updated room, and player choice.

#### 4. `winner`
- **Payload:** `{ winnerSocketId: string, roomId: string }`
- **Behavior:**
  1. Validates `roomId`.
  2. Locates winning player by socket ID.
  3. Increments winner's `points` by `1` and saves room.
  4. Checks if `points >= maxRounds`. Emits `endGame` if game is over; otherwise emits `pointIncrease`.

---

### 📤 Server-to-Client Broadcast Events (Outgoing)

| Event Name | Recipient | Payload | Description |
|---|---|---|---|
| `createRoomSuccess` | Room Channel | `Room` Object | Notifies host that room creation succeeded. |
| `joinRoomSuccess` | Room Channel | `Room` Object | Notifies guest and host that guest successfully connected. |
| `updatePlayers` | Room Channel | `Array<Player>` | Sends updated list of participants to update UI headers. |
| `updateRoom` | Room Channel | `Room` Object | Synchronizes general room properties. |
| `tapped` | Room Channel | `{ index, room, choice }` | Broadcasts grid tile tap (index 0-8) and player symbol ('X' or 'O'). |
| `pointIncrease` | Room Channel | `Player` Object | Notifies clients to update round leaderboard scores. |
| `endGame` | Room Channel | `Player` Object | Triggers final game victory dialog/screen on clients. |
| `errorOccurred` | Specific Socket | `String` (message) | Sends error alert message (e.g. invalid room code). |

---

## 🔍 Comprehensive Codebase Walkthrough

### `index.js` (Server Entrypoint & Event Engine)

```javascript
1: import express from "express";
2: import { Server as SocketIoServer } from "socket.io";
3: import http from "http";
4: import mongoose from "mongoose";
5: import dotenv from "dotenv";
6: import Room from "./models/room.js";
7: import Player from "./models/player.js";
```
- **Lines 1–7:** Utilizes native ES module imports (`"type": "module"` in `package.json`). Imports web framework, socket server, native Node HTTP module, database ODM, environment reader, and Mongoose models.

```javascript
9: dotenv.config();
10: const app = express();
11: const port = process.env.PORT || 3000;
12: const httpServer = http.createServer(app);
13: const io = new SocketIoServer(httpServer);
```
- **Lines 9–13:** Initializes environment variables. Instantiates the Express application framework and wraps it inside Node's native HTTP server (`httpServer`). Socket.IO (`io`) attaches directly to `httpServer` to handle WebSocket handshake upgrades.

```javascript
16: mongoose
17:   .connect("REDACTED_MONGODB_URI")
18:   .then(() => console.log("Connection success to DB"))
19:   .catch((e) => console.log("Error connectiong to DB", e));
```
- **Lines 16–25:** Connects to MongoDB Atlas cloud database cluster using Mongoose connection management.

```javascript
27: io.on("connection", (socket) => {
...
173: });
```
- **Lines 27–173:** Registers the primary Socket.IO connection event listener. Whenever a Flutter client connects, a unique `socket` object with `socket.id` is generated.

```javascript
175: app.use(express.json());
176: 
177: httpServer.listen(port, "0.0.0.0", () => {
178:   console.log("Server listening @", port);
179: });
```
- **Lines 175–179:** Configures standard JSON body parser middleware and starts the server on host `"0.0.0.0"`. Binds to all network interfaces, enabling external connections from Android emulators, iOS simulators, and real mobile devices on the local Wi-Fi network.

---

## ⚠️ Bugs, Security Concerns & Fixes

During static analysis of the codebase, two critical issues were detected:

### 1. Single-Equals Assignment Bug in `winner` Event (`index.js`: line 156)
#### Issue:
```javascript
// BROKEN (Line 155-157 in index.js)
let player = room.players.find(
  (player) => (player.socketID = winnerSocketId), // ❌ Assignment '=' instead of comparison '==='
);
```
In JavaScript array `.find()`, `(player.socketID = winnerSocketId)` assigns `winnerSocketId` to every player object and returns a truthy value on the first element. As a result, points are always awarded to the first player in `room.players` regardless of who actually won!

#### Recommended Fix:
```javascript
// FIXED
let player = room.players.find(
  (player) => player.socketID === winnerSocketId, // ✅ Strict equality check
);
```

---

### 2. Hardcoded Credentials in `index.js` (Line 18)
#### Issue:
```javascript
// BROKEN (Line 17-19 in index.js)
mongoose.connect(
  "REDACTED_MONGODB_URI"
);
```
Database connection credentials are exposed in source code instead of referencing `.env`.

#### Recommended Fix:
```javascript
// FIXED
mongoose.connect(process.env.MONGO_DB_URI)
  .then(() => console.log("Connection success to DB"))
  .catch((e) => console.log("Error connecting to DB", e));
```

---

## 🚀 Installation & Local Setup Guide

### Prerequisites
- [Node.js](https://nodejs.org/) (v18.0.0 or higher)
- [npm](https://www.npmjs.com/) (v9.0.0 or higher)
- A working MongoDB database instance or [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) account.

### Step-by-Step Installation

1. **Navigate to the server directory:**
   ```bash
   cd /Users/macbook/FlutterProjects/2-TicTacToe/server
   ```

2. **Install Node.js dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Verify or create a `.env` file in the root of `server/`:
   ```env
   PORT=3000
   MONGO_DB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/TICTACTOE
   ```

4. **Start Development Server (with hot reloading):**
   ```bash
   npm run dev
   ```
   *Expected Output:*
   ```text
   [nodemon] 3.1.14
   [nodemon] to restart at any time, enter `rs`
   [nodemon] watching path(s): *.*
   [nodemon] starting `node ./index.js`
   Server listening @ 3000
   Connection success to DB
   ```

5. **Start Production Server:**
   ```bash
   npm start
   ```

---

## 📱 Flutter Frontend Integration Guide

To connect a Flutter mobile app to this Node.js server:

### 1. Add Dependency in Flutter (`pubspec.yaml`)
```yaml
dependencies:
  flutter:
    sdk: flutter
  socket_io_client: ^2.0.3+1
```

### 2. Connect to Server from Flutter (`lib/services/socket_methods.dart`)
```dart
import 'package:socket_io_client/socket_io_client.dart' as IO;

class SocketService {
  late IO.Socket _socket;

  void connectServer(String serverIp) {
    // Note: Use your machine's local IP address (e.g. 192.168.1.5:3000) for real devices,
    // or 10.0.2.2:3000 for Android Emulator.
    _socket = IO.io('http://$serverIp:3000', <String, dynamic>{
      'transports': ['websocket'],
      'autoConnect': false,
    });

    _socket.connect();

    _socket.onConnect((_) {
      print('Connected to Socket.IO Server: ${_socket.id}');
    });

    // Register event listeners
    _socket.on('createRoomSuccess', (roomData) {
      print('Room Created Successfully: $roomData');
    });

    _socket.on('tapped', (data) {
      print('Tile tapped at index: ${data['index']} by choice: ${data['choice']}');
    });

    _socket.on('errorOccurred', (errorMsg) {
      print('Server Error: $errorMsg');
    });
  }

  void createRoom(String nickname) {
    _socket.emit('createRoom', {'nickname': nickname});
  }

  void joinRoom(String nickname, String roomId) {
    _socket.emit('joinRoom', {'nickname': nickname, 'roomId': roomId});
  }

  void tapGrid(int index, String roomId) {
    _socket.emit('tap', {'index': index, 'roomId': roomId});
  }
}
```

---

## 📄 License & Maintainers
Distributed under the ISC License. Created for the Flutter Multiplayer Tic-Tac-Toe project.
