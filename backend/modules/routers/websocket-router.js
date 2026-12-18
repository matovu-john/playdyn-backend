const {gameManager} = require('../GAMES/matatu/game-manager.js');
const sendMessage = require('../helpers/send-message-thru-websocket.js');
const invitationsHandler = require('../invitations-handler.js');

function websocketRouter(message, socket) {
    const path = message.path;
    let errMssg;

    if (path === '/api/game-sessions') {
        const gameType = message.gameType;
    
        if (gameType === 'matatu') {
            gameManager.makeAmove(message);
        } else {
            errMssg = {
                status: 'failed',
                reason: `Theres no such game on Playdyn called ${gameType}`
            }
            sendMessage(errMssg);
        }
        return;
    }

    if (path === '/api/game-sessions/replay') {
        gameManager.handleReplay(message);
        return;
    }

    if (path === '/api/invitations') {
        invitationsHandler(message);
        return;
    }
    
    errMssg = {
        status: 'failed',
        reason: `Playdyn does not recognize the path ${path}`
    }

    socket.send(JSON.stringify(errMssg));
    

    
}

module.exports = websocketRouter;