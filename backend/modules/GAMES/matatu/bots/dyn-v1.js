const myId = 'dyn_v1';

function makeRequest(game, actionData) {
  return {
    path: '/api/game-sessions',
    gameType: 'matatu',
    gameId: game.id,
    actionData: { playerId: myId, ...actionData }
  };
}

function playCard(game, card) {
  return makeRequest(game, { action: 'play-card', cardId: card.id });
}

function drawCard(game) {
  return makeRequest(game, { action: 'draw-card' });
}

function changeSuitTo(game, suit) {
  return makeRequest(game, { action: 'change-suit', newSuit: suit });
}

function dyn(game) {
  const myHand = game.players.find(player => player.id === myId).hand;
  const topCard = game.topCard;

  if (topCard === null) {
    return playCard(game, myHand[0]);
  }

  if (game.newSuit !== null) {
    const card = myHand.find(c => c.suit === game.newSuit);
    return card ? playCard(game, card) : drawCard(game);
  }

  if (game.awaitingSuitChange) {
    const suits = ['♠', '♣', '♥', '♦'];
    const newSuit = suits[Math.floor(Math.random() * suits.length)];
    return changeSuitTo(game, newSuit);
  }

  if (topCard.rank === 2 && game.pendingPick2) {
    const two = myHand.find(c => c.rank === 2);
    return two ? playCard(game, two) : drawCard(game);
  }

  const playableCards = myHand.filter(card =>
    card.suit === topCard.suit || card.rank === topCard.rank || card.rank === 'A'
  );

  if (playableCards.length === 0) {
    return drawCard(game);
  }

  return playCard(game, playableCards[0]);
}

module.exports = dyn;