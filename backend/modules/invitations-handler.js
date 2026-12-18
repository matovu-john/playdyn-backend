const {sendMessage} = require('./helpers/send-message-thru-websocket.js');

function invitationsHandler(req) {
    if (req.type === 'join') {
        
    }

    if (req.type === 'invite') {
        console.log('User wants to create a game session');
        sendMessage(req.userId, {type: 'invitationId'});
    }
}

module.exports = invitationsHandler;