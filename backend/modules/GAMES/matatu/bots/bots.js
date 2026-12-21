// ============================================================
// SHARED HELPERS (private — not exported)
// ============================================================

function makeRequest(game, id, actionData) {
  return {
    path: '/api/game-sessions',
    gameType: 'matatu',
    action: 'move',
    gameId: game.id,
    actionData: { playerId: id, ...actionData }
  };
}

function play(game, id, card) {
  return makeRequest(game, id, { action: 'play-card', cardId: card.id });
}

function draw(game, id) {
  return makeRequest(game, id, { action: 'draw-card' });
}

function pass(game, id) {
  return makeRequest(game, id, { action: 'pass-turn' });
}

function drawOrPass(game, id) {
  return game.hasDrawnThisTurn ? pass(game, id) : draw(game, id);
}

function changeSuit(game, id, suit) {
  return makeRequest(game, id, { action: 'change-suit', newSuit: suit });
}

function getHand(game, id) {
  return game.players.find(p => p.id === id).hand;
}

function getLegalCards(game, hand) {
  const top = game.topCard;
  if (top === null) return hand;
  if (game.newSuit !== null) return hand.filter(c => c.rank === 'A' || c.suit === game.newSuit);
  if (game.pendingPick2)    return hand.filter(c => c.rank === 2);
  return hand.filter(c => c.rank === 'A' || c.suit === top.suit || c.rank === top.rank);
}

function countSuits(hand) {
  const counts = { '♠': 0, '♣': 0, '♥': 0, '♦': 0 };
  for (const c of hand) {
    if (c.rank !== 'A' && counts[c.suit] !== undefined) {
      counts[c.suit]++;
    }
  }
  return counts;
}

// ============================================================
// THE bots OBJECT — three methods
// ============================================================

const bots = {

  // ---------- V1: random / greedy ----------
  dynRookie(game) {
    const id = 'dynRookie';
    const hand = getHand(game, id);

    if (game.topCard === null) {
      return play(game, id, hand[0]);
    }

    if (game.newSuit !== null) {
      const card = hand.find(c => c.suit === game.newSuit);
      return card ? play(game, id, card) : drawOrPass(game, id);
    }

    if (game.awaitingSuitChange) {
      const suits = ['♠', '♣', '♥', '♦'];
      const newSuit = suits[Math.floor(Math.random() * suits.length)];
      return changeSuit(game, id, newSuit);
    }

    if (game.topCard.rank === 2 && game.pendingPick2) {
      const two = hand.find(c => c.rank === 2);
      return two ? play(game, id, two) : drawOrPass(game, id);
    }

    const legal = getLegalCards(game, hand);
    if (legal.length === 0) return drawOrPass(game, id);

    return play(game, id, legal[0]);
  },

  // ---------- V2: strategic ----------
  dynPro(game) {
    const id = 'dynPro';
    const hand = getHand(game, id);

    const myIndex = game.players.findIndex(p => p.id === id);
    const nextPlayer = game.players[(myIndex + 1) % game.players.length];

    if (game.awaitingSuitChange) {
      const counts = countSuits(hand);
      const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
      const bestSuit = hand.length === 0 ? sorted[sorted.length - 1] : sorted[0];
      return changeSuit(game, id, bestSuit);
    }

    const legal = getLegalCards(game, hand);
    if (legal.length === 0) return drawOrPass(game, id);
    if (game.pendingPick2) return play(game, id, legal[0]);

    const counts = countSuits(hand);
    const oppDanger = nextPlayer.hand.length <= 2;
    const endgame   = hand.length <= 2;

    const scored = legal.map(c => {
      let score = 0;
      if (c.rank === 'A') score += 100;
      if (c.rank === 2)   score += 50;
      score += counts[c.suit] ?? 0;

      if (oppDanger && (c.rank === 2 || c.rank === 'A')) score -= 80;
      if (endgame && c.rank !== 'A' && c.rank !== 2)     score -= 20;

      if (game.cutter && c.suit === game.cutter.suit && c.rank === 7 && legal.length > 1) {
        score += 200;
      }

      score += c.id.charCodeAt(c.id.length - 1) / 1000;

      return { card: c, score };
    }).sort((a, b) => a.score - b.score);

    return play(game, id, scored[0].card);
  },

  // ---------- V3: master ----------
  dynMaster(game) {
    const id = 'dynMaster';
    const hand = getHand(game, id);
    const myIndex = game.players.findIndex(p => p.id === id);
    const nextPlayer = game.players[(myIndex + 1) % game.players.length];
    const opponents = game.players.filter(p => p.id !== id);

    // ------------------------------------------------------------------
    // 1. Fair Card Counting using real c.value from visible cards
    // ------------------------------------------------------------------
    const seenCards = [...hand, ...(game.discardPile || [])];
    if (game.cutter) seenCards.push(game.cutter);

    const seenTotalValue = seenCards.reduce((sum, c) => sum + c.value, 0);
    const seenCount = seenCards.length;
    const unseenCount = Math.max(1, 52 - seenCount);

    const discardedSuits = { '♠': 0, '♣': 0, '♥': 0, '♦': 0 };
    for (const c of (game.discardPile || [])) {
      if (discardedSuits[c.suit] !== undefined) discardedSuits[c.suit]++;
    }

    const estDeckTotal = seenCount > 10 ? (seenTotalValue / seenCount) * 52 : 380;
    const estUnseenAvg = Math.max(3, (estDeckTotal - seenTotalValue) / unseenCount);

    // ------------------------------------------------------------------
    // 2. Forced suit change after playing an Ace
    // ------------------------------------------------------------------
    if (game.awaitingSuitChange) {
      const counts = countSuits(hand);
      const suits = ['♠', '♣', '♥', '♦'];

      // Pick strongest suit; break ties by whichever suit is most depleted in discardPile
      suits.sort((a, b) => (counts[b] - counts[a]) || (discardedSuits[b] - discardedSuits[a]));
      return changeSuit(game, id, suits[0]);
    }

    // ------------------------------------------------------------------
    // 3. Legal moves & Pick-2 defense
    // ------------------------------------------------------------------
    const legal = getLegalCards(game, hand);
    if (legal.length === 0) return drawOrPass(game, id);

    const counts = countSuits(hand);

    if (game.pendingPick2) {
      const bestTwo = [...legal].sort((a, b) => (counts[b.suit] || 0) - (counts[a.suit] || 0))[0];
      return play(game, id, bestTwo);
    }

    // ------------------------------------------------------------------
    // 4. Score every legal card using real engine rules
    // ------------------------------------------------------------------
    const oppDanger = nextPlayer.hand.length <= 2;
    const oppOneCard = nextPlayer.hand.length === 1;
    const myTotal = hand.reduce((sum, c) => sum + c.value, 0);

    const minOpponentEstTotal = Math.min(
      ...opponents.map(p => p.hand.length * estUnseenAvg)
    );

    const isSkip = (c) => c.rank === 8 || c.rank === 'J';
    const isCutter = (c) => game.cutter && c.suit === game.cutter.suit && c.rank === 7;

    const scored = legal.map(c => {
      let score = 0;

      // RULE A: Instant Win Check (matches approveMove order: empty hand -> cutter)
      if (hand.length === 1) {
        return { card: c, score: -10000 };
      }

      if (isCutter(c)) {
        const myTotalAfterCut = myTotal - c.value;
        const margin = oppOneCard ? 0 : 5;
        if (myTotalAfterCut + margin < minOpponentEstTotal) {
          return { card: c, score: -5000 };
        } else {
          score += 500;
        }
      }

      // RULE B: Shed highest real c.value cards first
      score -= c.value * 1.5;

      // RULE C: Play from dominant suit to maintain control
      score -= (counts[c.suit] ?? 0) * 5;

      // RULE D: Preserve rank-bridge cards while current suit is still playable
      const hasBridge = hand.some(o => o.id !== c.id && o.rank === c.rank && o.suit !== c.suit);
      if (hasBridge && (counts[c.suit] ?? 0) > 1 && c.rank !== 'A' && c.rank !== 2) {
        score += 14;
      }

      // RULE E: Aces & 2s — save for emergencies, unleash when opponent is close to winning
      if (c.rank === 'A') score += oppDanger ? -110 : 95;
      if (c.rank === 2)   score += oppDanger ? -95 : 50;

      // RULE F: Extra-turn cards (8 and J)
      if (isSkip(c)) {
        const validFollowUps = hand.filter(o =>
          o.id !== c.id && (o.suit === c.suit || o.rank === c.rank || o.rank === 'A')
        );

        if (validFollowUps.length > 0) {
          const bestFollowUp = validFollowUps.reduce((best, cur) =>
            cur.value > best.value ? cur : best
          );
          if (hand.length === 2 && !isSkip(bestFollowUp)) {
            score -= 200;
          } else if (isCutter(bestFollowUp) && (myTotal - c.value - bestFollowUp.value + 5 < minOpponentEstTotal)) {
            score -= 300;
          } else {
            score -= (30 + bestFollowUp.value);
          }
        } else {
          score += 120;
        }
      }

      // RULE G: Endgame — never leave an unplayable 8/J as our final card
      if (hand.length === 2) {
        const other = hand.find(o => o.id !== c.id);
        if (other && isSkip(other) && !isSkip(c)) {
          score += 90;
        }
      }

      // Deterministic tie-breaker
      const lastChar = c.id.charCodeAt(c.id.length - 1);
      score += Number.isFinite(lastChar) ? lastChar / 1000 : 0;

      return { card: c, score };
    }).sort((a, b) => a.score - b.score);

    return play(game, id, scored[0].card);
  }

};

module.exports = bots;
