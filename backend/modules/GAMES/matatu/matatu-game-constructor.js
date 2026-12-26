const DECK = require('../../data/cards.js');

class Game {
    constructor(playersObjects) {
        this.players = playersObjects.map((player) => {
            player.hand = [];
            player.wins = player.wins || 0;
            player.points = 0;
            return player;
        });
        this.id = null;
        this.drawPile = [];
        this.discardPile = [];
        this.cutter = null;
        this.topCard = null;
        this.newSuit = null;
        this.direction = 1;
        this.currentPlayerIndex = 0;
        this.currentPlayerId = this.players[0].id;
        this.pendingPick2 = false;
        this.awaitingSuitChange = false;
        this.hasDrawnThisTurn = false;
        this.winner = null;
        this.winReason = null;
        this.status = 'playing';
        this.totalRounds = 0;
        this.start();
    }

    static fromJSON(data) {
        const game = Object.create(Game.prototype);
        Object.assign(game, data);
        return game;
    }

    start() {
        this.drawPile = this.shuffle(DECK);
        this.drawPile.forEach((card, index) => {
            card.id = `card${index + 1}`;
        });
        this.id = `matatu-${Math.floor(Math.random() * 1000)}`;
        this.dealCards();
        this.cutter = this.drawPile.pop();
    }

    replay() {
        this.players.forEach((player) => {
            player.hand.length = 0;
            player.points = 0;
        });
        this.discardPile.length = 0;
        this.drawPile.length = 0;
        this.topCard = null;
        this.newSuit = null;
        this.pendingPick2 = false;
        this.awaitingSuitChange = false;
        this.hasDrawnThisTurn = false;
        this.gameOver = false;
        this.status = 'playing';

        let winnerIndex = this.players.findIndex(p => p.id === this.winner);
        if (winnerIndex === -1) {
            winnerIndex = this.players.length - 1;
        }

        const loserIndex = (winnerIndex + 1) % this.players.length;
        this.currentPlayerIndex = loserIndex;
        this.currentPlayerId = this.players[this.currentPlayerIndex].id;

        this.drawPile = this.shuffle(DECK);
        this.drawPile.forEach((card, index) => {
            card.id = `card${index + 1}`;
        });
        this.dealCards();
        this.cutter = this.drawPile.pop();
    }

    shuffle(deck) {
        const shuffledDeck = [...deck];

        for (let i = shuffledDeck.length - 1; i > 0; i--) {
            const randomIndex = Math.floor(Math.random() * (i + 1));
            [shuffledDeck[i], shuffledDeck[randomIndex]] = [shuffledDeck[randomIndex], shuffledDeck[i]];
        }

        return shuffledDeck;
    }

    reshuffle() {
        if (this.discardPile.length <= 1) return false;

        const cardsToRecycle = this.discardPile.filter(card => card.id !== this.topCard.id);
        for (let i = cardsToRecycle.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cardsToRecycle[i], cardsToRecycle[j]] = [cardsToRecycle[j], cardsToRecycle[i]];
        }

        this.drawPile = cardsToRecycle;
        this.discardPile = [this.topCard];
        return true;
    }

    drawOneCard() {
        let reshuffled = false;

        if (this.drawPile.length === 0) {
            reshuffled = this.reshuffle();
        }

        if (this.drawPile.length === 0) {
            return { card: null, reshuffled };
        }

        return { card: this.drawPile.pop(), reshuffled };
    }

    dealCards() {
        for (let i = 0; i < 7; i++) {
            this.players.forEach((player) => {
                const card = this.drawPile.pop();
                player.hand.push(card);
            });
        }
    }

    approveMove(actionData) {
        if (this.awaitingSuitChange && actionData.action !== 'change-suit') {
            return {
                ok: false,
                reason: 'you are expected to change suit',
                playerId: actionData.playerId,
                nextPlayerId: this.currentPlayerId
            };
        }

        const givenPlayerId = actionData.playerId;
        const cardId = actionData.cardId;

        if (!this.isValidPlayer(givenPlayerId)) {
            return {
                ok: false,
                reason: `player with id-${givenPlayerId} does not exist in this game session`,
                playerId: givenPlayerId
            };
        }

        if (!this.isTheirTurn(givenPlayerId)) {
            return {
                ok: false,
                reason: 'it is not yet your turn',
                playerId: givenPlayerId
            };
        }

        if (actionData.action === 'play-card') {
            const hand = this.players[this.players.findIndex(p => p.id === givenPlayerId)].hand;
            const card = hand.find(c => c.id === cardId);

            if (!this.isTheirCard(hand, cardId)) {
                return { ok: false, reason: 'You dont own this card', playerId: givenPlayerId };
            }

            if (!this.isValidMove(card)) {
                return { ok: false, reason: 'Invalid move', playerId: givenPlayerId };
            }

            this.playCard(hand, cardId);

            if (this.isHandEmpty(hand)) {
                this.endGame(this.currentPlayerId, 'emptied');
                return {
                    ok: true,
                    action: 'play-card',
                    card: this.topCard,
                    gameOver: true,
                    winnerId: this.winner,
                    winReason: this.winReason,
                    playerId: givenPlayerId,
                    players: this.players,
                    totalRounds: this.totalRounds
                };
            }

            if (card.rank === 8 || card.rank === 'J') {
                this.hasDrawnThisTurn = false;
                return {
                    ok: true,
                    nextPlayerId: this.currentPlayerId,
                    playerId: givenPlayerId,
                    action: 'play-card',
                    card: card,
                    canPass: false
                };
            }

            if (this.isCutter(card)) {
                const handsTotal = this.calculateHandsTotal();
                const lowest = Math.min(...handsTotal.map(p => p.total));
                const lowestPlayers = handsTotal.filter(p => p.total === lowest);

                if (lowestPlayers.length > 1) {
                    this.endGame(null, 'draw');
                    return {
                        ok: true,
                        action: 'play-card',
                        card: card,
                        gameOver: true,
                        winnerId: this.winner,
                        winReason: this.winReason,
                        playerId: givenPlayerId,
                        players: this.players,
                        totalRounds: this.totalRounds
                    };
                } else {
                    const winner = handsTotal.reduce((lowestPlayer, currentPlayer) => {
                        if (lowestPlayer.total < currentPlayer.total) return lowestPlayer;
                        return currentPlayer;
                    });
                    this.endGame(winner.playerId, 'chopped');
                    return {
                        ok: true,
                        action: 'play-card',
                        card: card,
                        gameOver: true,
                        winnerId: this.winner,
                        winReason: this.winReason,
                        playerId: givenPlayerId,
                        players: this.players,
                        totalRounds: this.totalRounds
                    };
                }
            }

            if (this.is2()) {
                this.pendingPick2 = true;
                this.goToNextPlayer();
                return {
                    ok: true,
                    nextPlayerId: this.currentPlayerId,
                    action: 'play-card',
                    card: card,
                    playerId: givenPlayerId,
                    canPass: false
                };
            }

            if (this.isA()) {
                this.awaitingSuitChange = true;
                return {
                    ok: true,
                    action: 'play-card',
                    action2: 'change-suit',
                    playerId: givenPlayerId,
                    card: card,
                    nextPlayerId: this.currentPlayerId,
                    canPass: false
                };
            }

            this.goToNextPlayer();
            return {
                ok: true,
                nextPlayerId: this.currentPlayerId,
                playerId: givenPlayerId,
                action: 'play-card',
                card: card,
                canPass: false
            };
        }

        else if (actionData.action === 'draw-card') {
            if (this.hasDrawnThisTurn) {
                return {
                    ok: false,
                    reason: 'You already drew a card this turn',
                    playerId: givenPlayerId
                };
            }

            const drawnCards = [];
            const wasPick2 = this.pendingPick2;
            const drawCount = this.pendingPick2 ? 2 : 1;
            let didReshuffle = false;

            for (let i = 0; i < drawCount; i++) {
                const { card, reshuffled } = this.drawOneCard();
                if (reshuffled) didReshuffle = true;
                if (card) drawnCards.push(card);
            }

            if (this.drawPile.length === 0 && this.reshuffle()) {
                didReshuffle = true;
            }

            const hand = this.players.find(p => p.id === givenPlayerId).hand;
            hand.push(...drawnCards);
            this.pendingPick2 = false;

            if (wasPick2) {
                this.goToNextPlayer();
                return {
                    ok: true,
                    nextPlayerId: this.currentPlayerId,
                    playerId: givenPlayerId,
                    action: 'draw-card',
                    cards: drawnCards,
                    canPass: false,
                    reshuffled: didReshuffle,
                    drawPile: this.drawPile
                };
            }

            if (!this.hasPlayableCard(hand)) {
                this.goToNextPlayer();
                return {
                    ok: true,
                    nextPlayerId: this.currentPlayerId,
                    playerId: givenPlayerId,
                    action: 'draw-card',
                    cards: drawnCards,
                    canPass: false,
                    autoPassed: true,
                    reshuffled: didReshuffle,
                    drawPile: this.drawPile
                };
            }

            this.hasDrawnThisTurn = true;
            return {
                ok: true,
                nextPlayerId: this.currentPlayerId,
                playerId: givenPlayerId,
                action: 'draw-card',
                cards: drawnCards,
                canPass: true,
                reshuffled: didReshuffle,
                drawPile: this.drawPile
            };
        }

        else if (actionData.action === 'pass-turn') {
            if (!this.hasDrawnThisTurn) {
                return {
                    ok: false,
                    reason: 'You must draw a card before passing',
                    playerId: givenPlayerId
                };
            }

            this.goToNextPlayer();
            return {
                ok: true,
                action: 'pass-turn',
                playerId: givenPlayerId,
                nextPlayerId: this.currentPlayerId,
                canPass: false
            };
        }

        else if (actionData.action === 'change-suit') {
            if (!this.awaitingSuitChange) {
                return { ok: false, reason: 'Cant change suit before playing an ace' };
            }

            const newSuit = actionData.newSuit;
            const isValidSuit = ["♠", "♣", "♥", "♦"].includes(newSuit);
            if (isValidSuit) {
                this.newSuit = newSuit;
                this.awaitingSuitChange = false;
                this.goToNextPlayer();
                return {
                    ok: true,
                    nextPlayerId: this.currentPlayerId,
                    action: 'approve-suit',
                    playerId: givenPlayerId,
                    selectedSuit: this.newSuit,
                    canPass: false
                };
            } else {
                return {
                    ok: false,
                    reason: 'Invalid suit',
                    playerId: givenPlayerId,
                    nextPlayerId: this.currentPlayerId
                };
            }
        }
    }

    isValidPlayer(givenPlayerId) {
        if (this.players.some(p => p.id === givenPlayerId)) return true;
    }

    isTheirTurn(givenPlayerId) {
        if (this.currentPlayerId === givenPlayerId) return true;
    }

    isTheirCard(hand, cardId) {
        if (hand.some(c => c.id === cardId)) return true;
    }

    isValidMove(card) {
        if (this.topCard === null) return true;

        if (this.newSuit !== null) {
            if (card.rank === 'A' || this.newSuit === card.suit) {
                return true;
            } else {
                return false;
            }
        }
        if (this.pendingPick2 && card.rank !== 2) return false;
        if (card.rank === 'A' || this.topCard.suit === card.suit || this.topCard.rank === card.rank) return true;
    }

    hasPlayableCard(hand) {
        return hand.some(card => this.isValidMove(card));
    }

    playCard(hand, cardId) {
        const card = hand.splice(hand.findIndex(c => c.id === cardId), 1)[0];
        this.topCard = card;
        this.discardPile.push(card);
        this.newSuit = null;
    }

    isHandEmpty(hand) {
        if (hand.length === 0) return true;
    }

    isCutter(card) {
        if (card.suit === this.cutter.suit && card.rank === 7) return true;
    }

    is2() {
        if (this.topCard.rank === 2) return true;
    }

    isA() {
        if (this.topCard.rank === 'A') return true;
    }

    goToNextPlayer() {
        this.hasDrawnThisTurn = false;
        this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
        this.currentPlayerId = this.players[this.currentPlayerIndex].id;
    }

    calculateHandsTotal() {
        const playersHandsTotal = this.players.map((player) => {
            const total = player.hand.reduce((runningTotal, card) => card.value + runningTotal, 0);
            return { playerId: player.id, total: total };
        });
        return playersHandsTotal;
    }

    endGame(winnerId, reason) {
        this.winner = winnerId;
        this.winReason = reason;
        this.gameOver = true;
        this.status = 'finished';
        this.totalRounds += 1;

        this.players.forEach((player) => {
            player.points = player.hand.reduce((runningTotal, card) => card.value + runningTotal, 0);
        });

        if (winnerId !== null) {
            const winningPlayer = this.players.find(p => p.id === winnerId);
            if (winningPlayer) {
                winningPlayer.wins = (winningPlayer.wins || 0) + 1;
            }
        }
    }
}

module.exports = Game;
