const notFound = require('../../helpers/not-found.js');
const { gameManager } = require('./game-manager.js');

function sendGameSession(id) {
    const game = gameManager.getOrLoadSession(id);

    if (!game) {
        return notFound(`No game session found with id "${id}". It may have expired or does not exist.`);
    }

    return function (req, res) {
        res.writeHead(200, {
            'Content-Type': 'application/json'
        });
        res.end(JSON.stringify(game));
    };
}

module.exports = {
    sendGameSession
};
