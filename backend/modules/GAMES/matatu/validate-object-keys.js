const validateKeys = {
    checkGameRequestKeys(gameRequest) {
        const requiredKeys = ['mode', 'playerId', 'opponents'];
        return requiredKeys.every(key => Object.hasOwn(gameRequest, key));
    },

    checkPlayCardObjectKeys(gameRequest) {
        const requiredKeys = ['path', 'gameType', 'action', 'gameId', 'actionData'];
        return requiredKeys.every(key => Object.hasOwn(gameRequest, key));
    }
};

module.exports = validateKeys;
