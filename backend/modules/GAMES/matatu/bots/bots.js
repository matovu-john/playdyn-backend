// ============================================================
// SHARED HELPERS (private — not exported)
// ============================================================

function makeRequest(game, id, actionData) {
  return {
    path: '/api/game-sessions',
    gameType: 'matatu',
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

function changeSuit(game, id, suit) {
  return makeRequest(game, id, { action: 'change-suit', newSuit: suit });
}

// ---- only needs the id, not the game ----
function getHand(game, id) {
  return game.players.find(p => p.id === id).hand;
}

// ---- only needs the hand ----
function getLegalCards(game, hand) {
  const top = game.topCard;
  if (top === null) return hand;
  if (game.newSuit !== null) return hand.filter(c => c.rank === 'A' || c.suit === game.newSuit);
  if (game.pendingPick2)    return hand.filter(c => c.rank === 2);
  return hand.filter(c => c.rank === 'A' || c.suit === top.suit || c.rank === top.rank);
}

function countSuits(hand) {
  const counts = { '♠': 0, '♣': 0, '♥': 0, '♦': 0 };
  for (const c of hand) if (c.rank !== 'A') counts[c.suit]++;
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
      return card ? play(game, id, card) : draw(game, id);
    }

    if (game.awaitingSuitChange) {
      const suits = ['♠', '♣', '♥', '♦'];
      const newSuit = suits[Math.floor(Math.random() * suits.length)];
      return changeSuit(game, id, newSuit);
    }

    if (game.topCard.rank === 2 && game.pendingPick2) {
      const two = hand.find(c => c.rank === 2);
      return two ? play(game, id, two) : draw(game, id);
    }

    const legal = getLegalCards(game, hand);
    if (legal.length === 0) return draw(game, id);

    return play(game, id, legal[0]);
  },

  // ---------- V2: smart / economical ----------
 /* dynPro(game) {
    const id = 'dynPro';
    const hand = getHand(game, id);

    if (game.awaitingSuitChange) {
      const counts = countSuits(hand);
      const bestSuit = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
      return changeSuit(game, id, bestSuit);
    }

    const legal = getLegalCards(game, hand);
    if (legal.length === 0) return draw(game, id);
    if (game.pendingPick2) return play(game, id, legal[0]);

    const counts = countSuits(hand);
    const scored = legal.map(c => {
      let score = 0;
      if (c.rank === 'A') score += 100;
      if (c.rank === 2)   score += 50;
      score += counts[c.suit] ?? 0;
      return { card: c, score };
    }).sort((a, b) => a.score - b.score);

    return play(game, id, scored[0].card);
  }, */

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
    if (legal.length === 0) return draw(game, id);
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

  dynMaster(game) {
  const id = 'dynMaster';
  const hand = getHand(game, id);
  const myIndex = game.players.findIndex(p => p.id === id);
  const nextPlayer = game.players[(myIndex + 1) % game.players.length];

  // ------------------------------------------------------------------
  // Matatu point values (2 is highest at 20, then A=15, face cards, pip)
  // ------------------------------------------------------------------
  const cardPoints = (c) => {
    if (c.rank === 2) return 20;
    if (c.rank === 'A') return 15;
    if (c.rank === 'K') return 13;
    if (c.rank === 'Q') return 12;
    if (c.rank === 'J') return 11;
    return Number(c.rank) || 0;   // '7' → 7, etc.
  };

  // Normalize rank to string so '8' and 8 both work
  const rankStr = (c) => String(c.rank);

  // ------------------------------------------------------------------
  // Suit counting — symbols, EXCLUDING Aces (wild)
  // ------------------------------------------------------------------
  const countSuits = (cards) => {
    const counts = { '♠': 0, '♣': 0, '♥': 0, '♦': 0 };
    for (const c of cards) {
      if (c.rank !== 'A' && counts[c.suit] !== undefined) {
        counts[c.suit]++;
      }
    }
    return counts;
  };

  // Estimate an opponent's hand total from hand SIZE only (avg ~8.5 pts/card)
  const AVG_PTS_PER_CARD = 8.5;
  const estimateOpponentTotal = (opp) => opp.hand.length * AVG_PTS_PER_CARD;

  // ------------------------------------------------------------------
  // 1. Forced suit change after playing an Ace
  // ------------------------------------------------------------------
  if (game.awaitingSuitChange) {
    const counts = countSuits(hand);
    const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    // Endgame: if this Ace emptied my hand, pick my WEAKEST suit to strand opponents.
    // Otherwise: pick my STRONGEST suit to keep follow-ups available.
    const bestSuit = hand.length === 0 ? sorted[sorted.length - 1] : sorted[0];
    return changeSuit(game, id, bestSuit);
  }

  // ------------------------------------------------------------------
  // 2. Legal moves & forced branches
  // ------------------------------------------------------------------
  const legal = getLegalCards(game, hand);
  if (legal.length === 0) return draw(game, id);
  if (game.pendingPick2) return play(game, id, legal[0]);

  // ------------------------------------------------------------------
  // 3. Score every legal card
  // ------------------------------------------------------------------
  const counts = countSuits(hand);
  const oppDanger = nextPlayer.hand.length <= 2;
  const endgame = hand.length <= 2;
  const myTotal = hand.reduce((sum, c) => sum + cardPoints(c), 0);

  // Global opponents total estimate (for cutter decisions)
  const opponentsTotal = game.players
    .filter(p => p.id !== id)
    .reduce((sum, p) => sum + estimateOpponentTotal(p), 0);
  const avgOpponentTotal = opponentsTotal / Math.max(1, game.players.length - 1);

  const scored = legal.map(c => {
    let score = 0;

    // (a) Prefer shedding high-point cards first
    score -= cardPoints(c);

    // (b) Prefer playing from suits we have many of (keeps variety)
    score -= (counts[c.suit] ?? 0) * 5;

    // (c) Aces & 2s: hoard normally, unleash when opponent is close to winning
    if (c.rank === 'A') score += oppDanger ? -90 : 100;
    if (c.rank === 2)   score += oppDanger ? -80 : 50;

    // (d) Skips (8 / J): smart follow-up check
    if (rankStr(c) === '8' || c.rank === 'J') {
      const hasFollowUp = hand.some(other =>
        other.id !== c.id &&
        (other.suit === c.suit || other.rank === c.rank || other.rank === 'A')
      );
      score += hasFollowUp ? -45 : 35;
    }

    // (e) Cutter 7 — only play it when we'd likely have the LOWEST total.
    //     The game ends when the cutter is played; the winner is whoever
    //     has the lowest hand total. We can't see opponents' hands, so we
    //     estimate: if myTotal-after-this-cut < avgOpponentTotal, cut!
    const isCutter7 = game.cutter && c.suit === game.cutter.suit && rankStr(c) === '7';
    if (isCutter7) {
      const myTotalAfterCut = myTotal - cardPoints(c);
      const likelyWin = myTotalAfterCut < avgOpponentTotal;
      if (likelyWin) {
        score -= 1000;             // play it — likely win
      } else {
        score += 300;              // protect it — too risky
      }
    }

    // (f) Endgame: don't strand ourselves with an unplayable 8/J
    if (endgame && hand.length === 2) {
      const otherCard = hand.find(o => o.id !== c.id);
      const otherIsDead = otherCard && (rankStr(otherCard) === '8' || otherCard.rank === 'J');
      const thisIsDead = rankStr(c) === '8' || c.rank === 'J';
      if (otherIsDead && !thisIsDead) {
        score += 60;               // play the normal card LAST, dead card FIRST
      }
    }

    // (g) Deterministic tie-breaker (card IDs end in a digit)
    const lastChar = c.id.charCodeAt(c.id.length - 1);
    score += Number.isFinite(lastChar) ? lastChar / 1000 : 0;

    return { card: c, score };
  }).sort((a, b) => a.score - b.score);

  const chosen = scored[0].card;

  // ------------------------------------------------------------------
  // 4. No "suicidal cut" stall — if the cutter is the ONLY legal move,
  //    play it. Drawing forever is worse than losing the cut.
  // ------------------------------------------------------------------
  return play(game, id, chosen);
}

};

module.exports = bots;