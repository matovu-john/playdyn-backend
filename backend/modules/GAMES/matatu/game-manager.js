const gameSessions = [];
const validateKeys = require('./validate-object-keys.js');
const validatePlayers = require('./validate-players.js');
const Game = require('./matatu-game-constructor.js');
const { sendMessage } = require('../../helpers/send-message-thru-websocket.js');
const { queries } = require('../../../database/database.js');
const bots = require('./bots/bots.js');

function persistGameState(game) {
    const humanPlayer = game.players.find(p => p.type === 'human');
    if (!humanPlayer) return;

    queries.saveSession.run({
        id: game.id,
        game_type: 'matatu',
        player_id: humanPlayer.id,
        status: game.status,
        state_json: JSON.stringify(game)
    });
}

const gameManager = {
    getOrLoadSession: function (gameId) {
        if (!gameId) return null;

        let game = gameSessions.find(g => g.id === gameId);
        if (game) return game;

        const row = queries.getSessionById.get(gameId);
        if (!row) return null;

        game = Game.fromJSON(JSON.parse(row.state_json));
        gameSessions.push(game);
        return game;
    },

    getGameId: function (gameRequest) {
        const hasAllKeys = validateKeys.checkGameRequestKeys(gameRequest);
        if (!hasAllKeys) {
            return { ok: false, reason: 'There are missing keys in the sent gameRequest Object' };
        }

        const areValidPlayers = validatePlayers(gameRequest);
        if (!areValidPlayers.ok) return areValidPlayers;

        const playerObjects = areValidPlayers.players;
        const newGame = new Game(playerObjects);
        const gameId = newGame.id;
        gameSessions.push(newGame);

        persistGameState(newGame);

        return { ok: true, gameId: gameId };
    },

    createGame: function (gameRequest, socket) {
        // Supports sending the payload either at the root or nested under gameRequest.data
        const payload = gameRequest.data || gameRequest;
        const result = this.getGameId(payload);

        if (!result.ok) {
            const errPayload = {
                ok: false,
                gameType: 'matatu',
                action: 'game-created',
                reason: result.reason
            };

            const recipientId = payload.playerId || payload.guestId;
            if (recipientId) {
                sendMessage(recipientId, errPayload);
            } else if (socket) {
                socket.send(JSON.stringify(errPayload));
            }
            return;
        }

        const newGame = this.getOrLoadSession(result.gameId);
        const humanPlayers = newGame.players.filter(p => p.type === 'human');

        humanPlayers.forEach((player) => {
            sendMessage(player.id, {
                ok: true,
                gameType: 'matatu',
                action: 'game-created',
                game: newGame
            });
        });

        // If a computer player has the opening turn, trigger its first move
        const firstPlayer = newGame.players[newGame.currentPlayerIndex];
        if (firstPlayer.type === 'computer') {
            const botzMove = bots[newGame.currentPlayerId](newGame);
            this.makeAmove(botzMove);
        }
    },

    makeAmove: function (gameRequest) {
        const senderId = gameRequest.actionData.playerId;
        const game = this.getOrLoadSession(gameRequest.gameId);

        if (!game) {
            sendMessage(senderId, {
                ok: false,
                gameType: 'matatu',
                playerId: senderId,
                reason: 'Invalid game session ID'
            });
            return;
        }

        const actionData = gameRequest.actionData;

        if (game.status === 'finished') {
            sendMessage(senderId, {
                ok: false,
                gameType: 'matatu',
                playerId: senderId,
                reason: 'This game has already finished'
            });
            return;
        }

        const response = {
            gameType: 'matatu',
            playerId: senderId,
            ...game.approveMove(actionData)
        };

        // Send rejected moves only to the requesting player and exit early
        if (!response.ok) {
            sendMessage(senderId, response);
            return;
        }

        persistGameState(game);

        const humanPlayers = game.players.filter(p => p.type === 'human');

        if (response.gameOver) {
            humanPlayers.forEach((player) => {
                const won = response.winnerId === player.id ? 1 : 0;
                queries.recordGameResult.run({ id: player.id, won });
            });
        }

        humanPlayers.forEach((player) => {
            sendMessage(player.id, response);
        });

        if (!response.nextPlayerId || response.gameOver) return;

        if (game.players[game.currentPlayerIndex].type === 'computer') {
            const botzMove = bots[response.nextPlayerId](game);
            this.makeAmove(botzMove);
        }
    },

    handleReplay: function (req) {
        const game = this.getOrLoadSession(req.gameId);
        const senderId = req.playerId;

        if (!game) {
            sendMessage(senderId, {
                ok: false,
                gameType: 'matatu',
                playerId: senderId,
                reason: 'Invalid game session ID'
            });
            return;
        }

        if (game.status !== 'finished') {
            sendMessage(senderId, {
                ok: false,
                gameType: 'matatu',
                playerId: senderId,
                reason: 'Game is still active'
            });
            return;
        }

        game.replay();
        persistGameState(game);

        const humanPlayers = game.players.filter(p => p.type === 'human');
        humanPlayers.forEach((player) => {
            sendMessage(player.id, {
                ok: true,
                gameType: 'matatu',
                action: 'replay',
                game: game
            });
        });

        const firstPlayer = game.players[game.currentPlayerIndex];
        if (firstPlayer.type === 'computer') {
            const botzMove = bots[game.currentPlayerId](game);
            this.makeAmove(botzMove);
        }
    }
};

module.exports = { gameManager, gameSessions };
