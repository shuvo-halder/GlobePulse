package seed

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"

	"github.com/jmoiron/sqlx"
)

const worldBankURL = "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL"

func applyPopulation(ctx context.Context, db *sqlx.DB) (int, error) {
	counts, err := fetchPopulation(ctx)
	if err != nil {
		return 0, err
	}
	updated := 0
	for code, population := range counts {
		result, err := db.ExecContext(ctx, `
			UPDATE countries
			SET population = $1, updated_at = NOW()
			WHERE code = $2 AND (population IS NULL OR population = 0)
		`, population, code)
		if err != nil {
			return updated, err
		}
		n, _ := result.RowsAffected()
		updated += int(n)
	}
	return updated, nil
}

func fetchPopulation(ctx context.Context) (map[string]int64, error) {
	out := map[string]int64{}
	for page := 1; page <= 3; page++ {
		body, pages, err := fetchWorldBankPage(ctx, page)
		if err != nil {
			return nil, err
		}
		parsed, err := parseWorldBank(body)
		if err != nil {
			return nil, err
		}
		for code, population := range parsed {
			out[code] = population
		}
		if page >= pages {
			break
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("world bank population feed was empty")
	}
	return out, nil
}

func fetchWorldBankPage(ctx context.Context, page int) ([]byte, int, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	query := url.Values{}
	query.Set("format", "json")
	query.Set("mrnev", "1")
	query.Set("per_page", "300")
	query.Set("page", fmt.Sprintf("%d", page))
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, worldBankURL+"?"+query.Encode(), nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", "GlobePulse-CountrySeed/1.0")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, 0, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, 0, fmt.Errorf("world bank HTTP %d", resp.StatusCode)
	}
	pages := 1
	var envelope []json.RawMessage
	if json.Unmarshal(body, &envelope) == nil && len(envelope) > 0 {
		var meta struct {
			Pages int `json:"pages"`
		}
		if json.Unmarshal(envelope[0], &meta) == nil && meta.Pages > 0 {
			pages = meta.Pages
		}
	}
	return body, pages, nil
}

func parseWorldBank(body []byte) (map[string]int64, error) {
	var envelope []json.RawMessage
	if err := json.Unmarshal(body, &envelope); err != nil {
		return nil, err
	}
	if len(envelope) < 2 {
		return nil, fmt.Errorf("world bank payload missing rows")
	}
	var rows []struct {
		ISO3  string   `json:"countryiso3code"`
		Value *float64 `json:"value"`
	}
	if err := json.Unmarshal(envelope[1], &rows); err != nil {
		return nil, err
	}
	out := map[string]int64{}
	for _, row := range rows {
		if len(row.ISO3) != 3 || row.Value == nil || *row.Value <= 0 {
			continue
		}
		out[row.ISO3] = int64(*row.Value)
	}
	return out, nil
}
