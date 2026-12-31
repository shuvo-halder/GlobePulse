package postgres

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/global-news/news-service/internal/domain"
)

func (r *IngestionRepository) ListThreats(ctx context.Context, eventType, query string, limit, offset int) ([]domain.ThreatEvent, error) {
	if r == nil || r.db == nil {
		return nil, fmt.Errorf("database not configured")
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	like := ""
	if query != "" {
		like = "%" + query + "%"
	}

	rows, err := r.db.QueryContext(ctx, `
		SELECT id, title, COALESCE(description, ''), event_type, COALESCE(category, ''),
		       COALESCE(severity, ''), COALESCE(confidence, 0), occurred_at,
		       latitude, longitude, COALESCE(country, ''), COALESCE(location_details, ''),
		       COALESCE(status, 'active')
		FROM threat_events
		WHERE ($1 = '' OR event_type = $1 OR category = $1)
		  AND ($2 = '' OR title ILIKE $2 OR country ILIKE $2 OR COALESCE(location_details, '') ILIKE $2)
		ORDER BY COALESCE(occurred_at, detected_at) DESC
		LIMIT $3 OFFSET $4
	`, eventType, like, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	events := make([]domain.ThreatEvent, 0)
	for rows.Next() {
		var event domain.ThreatEvent
		var occurred sql.NullTime
		var lat, lng sql.NullFloat64
		if err := rows.Scan(
			&event.ID, &event.Title, &event.Description, &event.EventType, &event.Category,
			&event.Severity, &event.Confidence, &occurred,
			&lat, &lng, &event.Country, &event.LocationDetails, &event.Status,
		); err != nil {
			return nil, err
		}
		if occurred.Valid {
			event.OccurredAt = occurred.Time
		} else {
			event.EventTimeUnknown = true
		}
		if lat.Valid && lng.Valid {
			event.Latitude = &lat.Float64
			event.Longitude = &lng.Float64
		} else {
			event.HasNoLocation = true
		}
		events = append(events, event)
	}
	return events, rows.Err()
}
