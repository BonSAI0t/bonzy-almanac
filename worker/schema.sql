-- Bug tracker votes (worker/src/index.js). Apply with:
--   npx wrangler@4 d1 execute bonzy-almanac-votes --remote --file worker/schema.sql
-- ballots: today's votes (and any day not folded yet). voter is a one-way daily id, never an IP.
CREATE TABLE IF NOT EXISTS ballots (
  day TEXT NOT NULL,
  voter TEXT NOT NULL,
  bug TEXT NOT NULL,
  PRIMARY KEY (day, voter, bug)
);
-- totals: finished days' votes per bug, with no voter ids.
CREATE TABLE IF NOT EXISTS totals (
  bug TEXT PRIMARY KEY,
  votes INTEGER NOT NULL
);
