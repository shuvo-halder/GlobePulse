package seed

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
)

const datasetURL = "https://raw.githubusercontent.com/mledoze/countries/master/countries.json"

//go:embed countries.json
var embedded []byte

type seedCountry struct {
	Code   string  `json:"code"`
	Name   string  `json:"name"`
	Region string  `json:"region"`
	Lat    float64 `json:"lat"`
	Lng    float64 `json:"lng"`
}

func Ensure(ctx context.Context, db *sqlx.DB) (int, string, error) {
	if db == nil {
		return 0, "", nil
	}
	if err := execSQL(ctx, db, countryDDL); err != nil {
		return 0, "", err
	}
	var existing int
	if err := db.GetContext(ctx, &existing, `SELECT COUNT(*) FROM countries`); err != nil {
		return 0, "", err
	}
	if existing == 0 {
		inserted, source, err := insertCountries(ctx, db)
		if err != nil {
			return 0, source, err
		}
		existing = inserted
		popSource := source
		if n, popErr := applyPopulation(ctx, db); popErr != nil {
			return inserted, popSource + "; world bank population unavailable", nil
		} else {
			return inserted, fmt.Sprintf("%s; world bank population rows %d", popSource, n), nil
		}
	}
	if n, popErr := applyPopulation(ctx, db); popErr != nil {
		return 0, "already seeded; world bank population unavailable", nil
	} else {
		return 0, fmt.Sprintf("already seeded; world bank population rows %d", n), nil
	}
}

func insertCountries(ctx context.Context, db *sqlx.DB) (int, string, error) {
	body, source, err := loadDataset(ctx)
	if err != nil {
		return 0, "", err
	}
	rows, err := decodeCountries(body)
	if err != nil && source != "embedded mledoze/countries snapshot" {
		body = embedded
		source = "embedded mledoze/countries snapshot"
		rows, err = decodeCountries(body)
	}
	if err != nil {
		return 0, source, err
	}

	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		return 0, source, err
	}
	defer tx.Rollback()

	inserted := 0
	for _, row := range rows {
		result, err := tx.ExecContext(ctx, `
			INSERT INTO countries (code, name, region, population, lat, lng, trending_topics, related_countries)
			VALUES ($1, $2, $3, 0, $4, $5, '[]', '[]')
			ON CONFLICT (code) DO NOTHING
		`, row.Code, row.Name, row.Region, row.Lat, row.Lng)
		if err != nil {
			return 0, source, err
		}
		n, _ := result.RowsAffected()
		inserted += int(n)
	}
	if err := tx.Commit(); err != nil {
		return 0, source, err
	}
	return inserted, source, nil
}

func loadDataset(ctx context.Context) ([]byte, string, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, datasetURL, nil)
	if err != nil {
		return embedded, "embedded mledoze/countries snapshot", nil
	}
	req.Header.Set("User-Agent", "GlobePulse-CountrySeed/1.0")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return embedded, "embedded mledoze/countries snapshot", nil
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil || resp.StatusCode != http.StatusOK || len(body) == 0 {
		return embedded, "embedded mledoze/countries snapshot", nil
	}
	return body, "mledoze/countries", nil
}

func decodeCountries(body []byte) ([]seedCountry, error) {
	var compact []seedCountry
	if err := json.Unmarshal(body, &compact); err == nil && len(compact) > 0 && compact[0].Code != "" && compact[0].Name != "" {
		return compact, nil
	}

	var remote []struct {
		Cca3   string `json:"cca3"`
		Region string `json:"region"`
		Name   struct {
			Common string `json:"common"`
		} `json:"name"`
		LatLng []float64 `json:"latlng"`
	}
	if err := json.Unmarshal(body, &remote); err != nil {
		return nil, err
	}
	rows := make([]seedCountry, 0, len(remote))
	for _, row := range remote {
		if row.Cca3 == "" || row.Name.Common == "" || len(row.LatLng) < 2 {
			continue
		}
		rows = append(rows, seedCountry{
			Code:   row.Cca3,
			Name:   row.Name.Common,
			Region: row.Region,
			Lat:    row.LatLng[0],
			Lng:    row.LatLng[1],
		})
	}
	if len(rows) == 0 {
		return nil, fmt.Errorf("country dataset was empty")
	}
	return rows, nil
}

func execSQL(ctx context.Context, db *sqlx.DB, script string) error {
	for _, part := range strings.Split(script, ";") {
		stmt := strings.TrimSpace(part)
		if stmt == "" {
			continue
		}
		if _, err := db.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

const countryDDL = `
CREATE TABLE IF NOT EXISTS countries (
    code VARCHAR(3) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    region VARCHAR(100),
    population BIGINT,
    risk_score FLOAT DEFAULT 0.0,
    sentiment FLOAT DEFAULT 0.0,
    trending_topics JSONB DEFAULT '[]',
    related_countries JSONB DEFAULT '[]',
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE countries ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE countries ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
`

// silence unused in case embed is satisfied by the directive alone
var _ = embed.FS{}
