const connectedUsers = new Map();

function sendMessage(id, message) {
    const socket = connectedUsers.get(id);

    if (!socket) {
        return false;
    }

    // 1 === WebSocket.OPEN (2 is CLOSING, 3 is CLOSED)
    if (socket.readyState !== 1) {
        if (socket.readyState > 1) {
            connectedUsers.delete(id);
        }
        return false;
    }

    try {
        socket.send(JSON.stringify(message));
        return true;
    } catch (err) {
        console.error(`Failed to send WebSocket message to ${id}:`, err.message);
        connectedUsers.delete(id);
        return false;
    }
}

module.exports = { sendMessage, connectedUsers };
