const crypto = require('crypto');
const webSocketLibrary = require('ws');
const ServerConstructor = webSocketLibrary.WebSocketServer;

const router = require('../modules/routers/websocket-router.js');
const { connectedUsers } = require('../modules/helpers/send-message-thru-websocket.js');
const { queries } = require('../database/database.js');

function setupWebSocket(server) {
    const ws_server = new ServerConstructor({
        server
    });

    ws_server.on('connection', (socket) => {
        socket.on('message', (rawMessage) => {
            let message;
            try {
                message = JSON.parse(rawMessage);
            } catch {
                return;
            }

                        // 1A. Verify existing guest credentials (returns only ok: true or ok: false)
            if (message.type === 'verify-guest') {
                const { userId, token } = message;
                const verifiedPlayer = (userId && token)
                    ? queries.verifyPlayer.get(userId, token)
                    : null;

                if (verifiedPlayer) {
                    socket.userId = verifiedPlayer.id;
                    connectedUsers.set(verifiedPlayer.id, socket);
                    socket.send(JSON.stringify({ type: 'verify-guest', ok: true }));
                } else {
                    socket.send(JSON.stringify({ type: 'verify-guest', ok: false }));
                }
                return;
            }

            // 1B. Explicitly create a brand-new guest account when the client asks
            if (message.type === 'create-guest') {
                const newGuestId = `guest_${crypto.randomUUID()}`;
                const newToken = crypto.randomBytes(32).toString('hex');
                const playerName = (typeof message.name === 'string' && message.name.trim())
                    ? message.name.trim()
                    : 'Guest';

                queries.createGuest.run({
                    id: newGuestId,
                    token: newToken,
                    name: playerName
                });

                socket.userId = newGuestId;
                connectedUsers.set(newGuestId, socket);

                socket.send(JSON.stringify({
                    type: 'create-guest',
                    ok: true,
                    id: newGuestId,
                    token: newToken,
                    name: playerName
                }));
                return;
            }


            // 2. Block unauthenticated messages
            if (!socket.userId) {
                socket.send(JSON.stringify({
                    ok: false,
                    reason: 'Not authenticated'
                }));
                return;
            }

            // 3. Enforce that the sender's playerId matches their verified socket.userId
            const claimedId = message.actionData?.playerId || message.playerId;
            if (claimedId && claimedId !== socket.userId) {
                socket.send(JSON.stringify({
                    ok: false,
                    reason: 'Player ID mismatch'
                }));
                return;
            }

            router(message, socket);
        });

        socket.on('close', () => {
            if (socket.userId) {
                if (connectedUsers.get(socket.userId) === socket) {
                    connectedUsers.delete(socket.userId);
                }
                console.log(`${socket.userId} disconnected and was removed from connectedUsers`);
            }
        });
    });

    return ws_server;
}

module.exports = { setupWebSocket };
