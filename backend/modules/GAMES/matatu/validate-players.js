const bots = [
    { name: 'Dyn Rookie', id: 'dynRookie', type: 'computer' },
    { name: 'Dyn Pro', id: 'dynPro', type: 'computer' },
    { name: 'Dyn Master', id: 'dynMaster', type: 'computer' }
];

function validatePlayers(gameRequest) {
    const players = [];
    const { playerId, opponents } = gameRequest;

    if (!playerId || typeof playerId !== 'string' || playerId.trim().length < 5) {
        return { ok: false, reason: `"${playerId}" is not a valid playerId` };
    }

    const playerName = gameRequest.playerName || 'Guest';
    players.push({ name: playerName, id: playerId, type: 'human' });

    if (!Array.isArray(opponents) || opponents.length === 0) {
        return { ok: false, reason: 'At least one opponent is required' };
    }

    for (const opponent of opponents) {
        if (opponent.type === 'computer') {
            const computerOpponent = bots.find(bot => bot.id === opponent.id);
            if (!computerOpponent) {
                return { ok: false, reason: `No computer player found with id "${opponent.id}"` };
            }
            players.push({ ...computerOpponent });
        } else if (opponent.type === 'human') {
            if (!opponent.id || opponent.id.trim().length < 5) {
                return { ok: false, reason: `Invalid human opponent id "${opponent.id}"` };
            }
            players.push({
                name: opponent.name || 'Guest',
                id: opponent.id,
                type: 'human'
            });
        } else {
            return { ok: false, reason: `We don't support "${opponent.type}" playerType yet` };
        }
    }

    return { ok: true, players };
}

module.exports = validatePlayers;
