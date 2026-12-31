package rollup

import (
	"context"
	"time"

	"github.com/jmoiron/sqlx"
)

func Start(ctx context.Context, db *sqlx.DB) {
	if db == nil {
		return
	}
	go func() {
		run(ctx, db)
		ticker := time.NewTicker(10 * time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				run(ctx, db)
			}
		}
	}()
}

func run(ctx context.Context, db *sqlx.DB) {
	if err := execSQL(ctx, db, analyticsDDL); err != nil {
		return
	}
	var ready bool
	if err := db.GetContext(ctx, &ready, `
		SELECT to_regclass('public.threat_events') IS NOT NULL
		   AND to_regclass('public.countries') IS NOT NULL
		   AND to_regclass('public.country_metrics') IS NOT NULL
	`); err != nil || !ready {
		return
	}
	_, _ = db.ExecContext(ctx, metricsSQL)
	_, _ = db.ExecContext(ctx, riskSQL)
}

func execSQL(ctx context.Context, db *sqlx.DB, script string) error {
	for _, part := range splitSQL(script) {
		if _, err := db.ExecContext(ctx, part); err != nil {
			return err
		}
	}
	return nil
}

func splitSQL(script string) []string {
	out := make([]string, 0)
	start := 0
	for i := 0; i < len(script); i++ {
		if script[i] != ';' {
			continue
		}
		stmt := trimSpace(script[start:i])
		if stmt != "" {
			out = append(out, stmt)
		}
		start = i + 1
	}
	if tail := trimSpace(script[start:]); tail != "" {
		out = append(out, tail)
	}
	return out
}

func trimSpace(s string) string {
	i := 0
	j := len(s)
	for i < j && (s[i] == ' ' || s[i] == '\n' || s[i] == '\t' || s[i] == '\r') {
		i++
	}
	for j > i && (s[j-1] == ' ' || s[j-1] == '\n' || s[j-1] == '\t' || s[j-1] == '\r') {
		j--
	}
	return s[i:j]
}

const analyticsDDL = `
CREATE TABLE IF NOT EXISTS analytics_events (
    id UUID PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT,
    country_code VARCHAR(3) NOT NULL,
    sentiment FLOAT,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE TABLE IF NOT EXISTS country_metrics (
    country_code VARCHAR(3) NOT NULL,
    date DATE NOT NULL,
    total_events BIGINT DEFAULT 0,
    avg_sentiment FLOAT DEFAULT 0.0,
    trending_score FLOAT DEFAULT 0.0,
    PRIMARY KEY (country_code, date)
);
CREATE INDEX IF NOT EXISTS idx_analytics_events_country_time ON analytics_events(country_code, timestamp);
CREATE INDEX IF NOT EXISTS idx_country_metrics_date ON country_metrics(date);
`

const metricsSQL = `
INSERT INTO country_metrics (country_code, date, total_events, avg_sentiment, trending_score)
SELECT
    c.code,
    DATE(COALESCE(t.occurred_at, t.detected_at)) AS date,
    COUNT(*)::bigint,
    AVG(
        CASE
            WHEN lower(COALESCE(t.severity, '')) IN ('critical', 'severe') THEN -0.9
            WHEN lower(COALESCE(t.severity, '')) = 'high' THEN -0.6
            WHEN lower(COALESCE(t.severity, '')) IN ('medium', 'moderate') THEN -0.2
            ELSE 0.05
        END
    ),
    COUNT(*)::double precision
FROM threat_events t
JOIN countries c ON lower(c.name) = lower(t.country)
WHERE t.country <> ''
  AND COALESCE(t.occurred_at, t.detected_at) >= NOW() - INTERVAL '14 days'
GROUP BY c.code, DATE(COALESCE(t.occurred_at, t.detected_at))
ON CONFLICT (country_code, date) DO UPDATE SET
    total_events = EXCLUDED.total_events,
    avg_sentiment = EXCLUDED.avg_sentiment,
    trending_score = EXCLUDED.trending_score
`

const riskSQL = `
UPDATE countries AS c
SET risk_score = LEAST(100, sub.n * 5),
    sentiment = sub.avg_sent,
    updated_at = NOW()
FROM (
    SELECT lower(country) AS name,
           COUNT(*)::float8 AS n,
           AVG(
               CASE
                   WHEN lower(COALESCE(severity, '')) IN ('critical', 'severe', 'high') THEN -0.7
                   ELSE 0.1
               END
           ) AS avg_sent
    FROM threat_events
    WHERE country <> ''
      AND COALESCE(occurred_at, detected_at) >= NOW() - INTERVAL '7 days'
    GROUP BY lower(country)
) AS sub
WHERE lower(c.name) = sub.name
`
