CREATE TABLE IF NOT EXISTS garden_plots (
  memorial_id TEXT PRIMARY KEY,
  sub_admin_pass TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'public',
  title TEXT NOT NULL DEFAULT 'In Loving Celebration',
  full_name TEXT NOT NULL,
  dates TEXT NOT NULL,
  epitaph TEXT NOT NULL,
  portrait_url TEXT DEFAULT '',
  portrait_style TEXT DEFAULT 'left: 69.2%; top: 21.6%; width: 10.6%; height: 29.8%; transform: perspective(900px) rotateX(0deg) rotateY(-6deg) rotateZ(0deg);',
  candle_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS garden_tributes (
  id SERIAL PRIMARY KEY,
  memorial_id TEXT NOT NULL REFERENCES garden_plots(memorial_id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
