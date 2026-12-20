const { gameManager: matatuManager } = require('../GAMES/matatu/game-manager.js');
const invitationsHandler = require('../invitations-handler.js');

const gameManagers = {
    matatu: matatuManager
};

function websocketRouter(message, socket) {
    const { path, gameType, action } = message;

    if (path === '/api/game-sessions') {
        const manager = gameManagers[gameType];

        if (!manager) {
            socket.send(JSON.stringify({
                ok: false,
                reason: `There is no such game on Playdyn called ${gameType}`
            }));
            return;
        }

        switch (action) {
            case 'create':
                manager.createGame(message, socket);
                break;

            case 'move':
                manager.makeAmove(message);
                break;

            case 'replay':
                manager.handleReplay(message);
                break;

            default:
                socket.send(JSON.stringify({
                    ok: false,
                    reason: `Unknown game action "${action}"`
                }));
        }
        return;
    }

    if (path === '/api/invitations') {
        invitationsHandler(message, socket);
        return;
    }

    socket.send(JSON.stringify({
        ok: false,
        reason: `Playdyn does not recognize the path ${path}`
    }));
}

module.exports = websocketRouter;
