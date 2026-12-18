const gamesRouter = require('./Game-routes/games-router.js')
const notFound = require('../helpers/not-found.js');
const bots = require('../data/bots.js');

let api;

function mainRouter(req, res) {

    if (req.method === 'OPTIONS') {
        return function(req, res) {
            res.writeHead(204);
            res.end();
        }
    }
    
   const url = new URL(req.url, `http://${req.headers.host}`);
    api = url.pathname;
  //  console.log(api)
    
    switch(api) {
        case '/api/game-sessions':
            return gamesRouter(req);

        case '/api/bots':
            sendHttp(res, bots);
            break;

        default:
            return notFound(`Our server does not recognize the route "${api}". Please check again to make sure it wasn't a typo.`);
    }
}

function sendHttp(res, message) {
   res.writeHead(200, {'Content-Type': 'application/javascript'});
   res.end(JSON.stringify(message));
}

module.exports = mainRouter;