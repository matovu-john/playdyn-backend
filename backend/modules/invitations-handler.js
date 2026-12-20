const crypto = require('crypto');
const { sendMessage } = require('./helpers/send-message-thru-websocket.js');
const { queries } = require('../database/database.js');
const { gameManager: matatuManager } = require('./GAMES/matatu/game-manager.js');

const gameManagers = {
    matatu: matatuManager
};

function invitationsHandler(message, socket) {
    const { action, inviteId, gameType = 'matatu' } = message;
    const senderId = socket.userId;

    // 1. Host creates a new invitation link
    if (action === 'create') {
        const host = queries.getPlayerStats.get(senderId);
        const hostName = (typeof message.playerName === 'string' && message.playerName.trim())
            ? message.playerName.trim()
            : (host?.name || 'Guest');

        const newInviteId = `inv_${crypto.randomBytes(6).toString('hex')}`;

        queries.createInvite.run({
            id: newInviteId,
            game_type: gameType,
            host_id: senderId,
            host_name: hostName
        });

        sendMessage(senderId, {
            path: '/api/invitations',
            ok: true,
            action: 'invite-created',
            inviteId: newInviteId,
            gameType
        });
        return;
    }

    // 2. Friend opens invite.html?id=... and requests invitation details
    if (action === 'get-info') {
        const invite = queries.getInviteById.get(inviteId);

        if (!invite) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'invite-info',
                reason: 'This invitation link does not exist or has expired.'
            });
            return;
        }

        sendMessage(senderId, {
            path: '/api/invitations',
            ok: true,
            action: 'invite-info',
            invite: {
                id: invite.id,
                gameType: invite.game_type,
                hostName: invite.host_name,
                hostId: invite.host_id,
                status: invite.status,
                createdAt: invite.created_at
            }
        });
        return;
    }

    // 3. Friend clicks Accept to claim the slot
    if (action === 'accept') {
        const invite = queries.getInviteById.get(inviteId);

        if (!invite) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'invite-accepted',
                reason: 'Invitation not found.'
            });
            return;
        }

        if (invite.host_id === senderId) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'invite-accepted',
                reason: 'You cannot accept your own invitation.'
            });
            return;
        }

        const guest = queries.getPlayerStats.get(senderId);
        const guestName = (typeof message.playerName === 'string' && message.playerName.trim())
            ? message.playerName.trim()
            : (guest?.name || 'Guest');

        // Atomic update: only succeeds if status is still 'open'
        const result = queries.acceptInvite.run({
            id: inviteId,
            guest_id: senderId,
            guest_name: guestName
        });

        if (result.changes === 0) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'invite-accepted',
                reason: 'Sorry, this slot was already taken by someone else!'
            });
            return;
        }

        // Confirm to the joining friend
        sendMessage(senderId, {
            path: '/api/invitations',
            ok: true,
            action: 'invite-accepted',
            inviteId,
            hostName: invite.host_name,
            gameType: invite.game_type
        });

        // Notify the host so they can click Start
        sendMessage(invite.host_id, {
            path: '/api/invitations',
            ok: true,
            action: 'guest-joined',
            inviteId,
            guestId: senderId,
            guestName
        });
        return;
    }

    // 4. Friend clicks Reject / Decline
    if (action === 'decline') {
        const invite = queries.getInviteById.get(inviteId);
        if (!invite) return;

        const result = queries.declineInvite.run(inviteId);
        if (result.changes > 0) {
            sendMessage(invite.host_id, {
                path: '/api/invitations',
                ok: true,
                action: 'guest-declined',
                inviteId
            });
        }

        sendMessage(senderId, {
            path: '/api/invitations',
            ok: true,
            action: 'invite-declined'
        });
        return;
    }

    // 5. Host clicks Start Match after guest has joined
    if (action === 'start') {
        const invite = queries.getInviteById.get(inviteId);

        if (!invite || invite.host_id !== senderId) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'match-started',
                reason: 'Only the host can start this match.'
            });
            return;
        }

        if (invite.status !== 'closed' || !invite.guest_id) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'match-started',
                reason: 'Waiting for an opponent to accept first.'
            });
            return;
        }

        const manager = gameManagers[invite.game_type];
        if (!manager) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'match-started',
                reason: `Unsupported game type: ${invite.game_type}`
            });
            return;
        }

        // Create the 2-player human game session
        const creationResult = manager.getGameId({
            mode: 'human',
            playerId: invite.host_id,
            playerName: invite.host_name,
            opponents: [
                {
                    id: invite.guest_id,
                    name: invite.guest_name,
                    type: 'human'
                }
            ]
        });

        if (!creationResult.ok) {
            sendMessage(senderId, {
                path: '/api/invitations',
                ok: false,
                action: 'match-started',
                reason: creationResult.reason
            });
            return;
        }

        const gameId = creationResult.gameId;
        queries.attachGameToInvite.run({ id: inviteId, game_id: gameId });

        // Broadcast the new gameId to BOTH players so both browsers redirect to Matatu
        const startPayload = {
            path: '/api/invitations',
            ok: true,
            action: 'match-started',
            gameType: invite.game_type,
            gameId
        };

        sendMessage(invite.host_id, startPayload);
        sendMessage(invite.guest_id, startPayload);
    }
}

module.exports = invitationsHandler;
