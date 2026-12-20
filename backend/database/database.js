const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = process.env.DB_PATH || path.resolve(__dirname, '../../playdyn-data/playdyn.db');

const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
console.log('Connected to SQLite database at:', dbPath);

db.exec(`
    CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        token TEXT NOT NULL,
        name TEXT DEFAULT 'Guest',
        wins INTEGER DEFAULT 0,
        games_played INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS game_sessions (
        id TEXT PRIMARY KEY,
        game_type TEXT NOT NULL,
        player_id TEXT NOT NULL,
        status TEXT NOT NULL,
        state_json TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS invitations (
        id TEXT PRIMARY KEY,
        game_type TEXT NOT NULL,
        host_id TEXT NOT NULL,
        host_name TEXT NOT NULL,
        guest_id TEXT,
        guest_name TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        game_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
`);

// Safely add the token column if upgrading an older players table
const playerColumns = db.pragma('table_info(players)');
const hasTokenColumn = playerColumns.some(col => col.name === 'token');
if (!hasTokenColumn) {
    db.exec(`ALTER TABLE players ADD COLUMN token TEXT NOT NULL DEFAULT ''`);
}

const queries = {
    createGuest: db.prepare(`
        INSERT INTO players (id, token, name)
        VALUES (@id, @token, @name)
    `),

    verifyPlayer: db.prepare(`
        SELECT id, name, wins, games_played
        FROM players
        WHERE id = ? AND token = ?
    `),

    recordGameResult: db.prepare(`
        UPDATE players
        SET wins = wins + @won,
            games_played = games_played + 1,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = @id
    `),

    getPlayerStats: db.prepare(`
        SELECT id, name, wins, games_played
        FROM players
        WHERE id = ?
    `),

    saveSession: db.prepare(`
        INSERT INTO game_sessions (id, game_type, player_id, status, state_json, updated_at)
        VALUES (@id, @game_type, @player_id, @status, @state_json, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
            status = excluded.status,
            state_json = excluded.state_json,
            updated_at = CURRENT_TIMESTAMP
    `),

    getSessionById: db.prepare(`
        SELECT * FROM game_sessions
        WHERE id = ?
    `),

    getActiveSessionByPlayer: db.prepare(`
        SELECT * FROM game_sessions
        WHERE player_id = ? AND game_type = ? AND status = 'playing'
        ORDER BY updated_at DESC
        LIMIT 1
    `),

    createInvite: db.prepare(`
        INSERT INTO invitations (id, game_type, host_id, host_name, status)
        VALUES (@id, @game_type, @host_id, @host_name, 'open')
    `),

    getInviteById: db.prepare(`
        SELECT * FROM invitations
        WHERE id = ?
    `),

    acceptInvite: db.prepare(`
        UPDATE invitations
        SET status = 'closed',
            guest_id = @guest_id,
            guest_name = @guest_name
        WHERE id = @id AND status = 'open'
    `),

    declineInvite: db.prepare(`
        UPDATE invitations
        SET status = 'declined'
        WHERE id = @id AND status = 'open'
    `),

    attachGameToInvite: db.prepare(`
        UPDATE invitations
        SET game_id = @game_id
        WHERE id = @id
    `)
};

module.exports = { db, queries };
