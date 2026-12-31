package connectors

import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/global-news/news-service/internal/domain"
	"github.com/google/uuid"
)

const (
	gdeltLastUpdateURL = "http://data.gdeltproject.org/gdeltv2/lastupdate.txt"
	gkgMaxBytes        = 32 << 20
	gkgMaxEvents       = 25
)

type GKGConnector struct {
	client *http.Client
}

func NewGKGConnector() *GKGConnector {
	return &GKGConnector{client: &http.Client{Timeout: 45 * time.Second}}
}

func (c *GKGConnector) Name() string       { return "GDELT GKG" }
func (c *GKGConnector) SourceType() string { return "api" }
func (c *GKGConnector) BaseURL() string    { return "https://gdeltproject.org" }

type gkgHit struct {
	RecordID string  `json:"record_id"`
	URL      string  `json:"url"`
	Source   string  `json:"source"`
	FullName string  `json:"full_name"`
	Country  string  `json:"country"`
	Lat      float64 `json:"lat"`
	Lng      float64 `json:"lng"`
	When     string  `json:"when"`
}

func (c *GKGConnector) Fetch(ctx context.Context) ([]domain.ExternalRecord, error) {
	index, err := c.get(ctx, gdeltLastUpdateURL)
	if err != nil {
		return nil, err
	}
	fileURL := gkgFileURL(string(index))
	if fileURL == "" {
		return nil, fmt.Errorf("gkg export missing from lastupdate")
	}
	zipped, err := c.get(ctx, fileURL)
	if err != nil {
		return nil, err
	}
	hits, err := hitsFromGKGZip(zipped)
	if err != nil {
		return nil, err
	}
	records := make([]domain.ExternalRecord, 0, len(hits))
	for _, hit := range hits {
		raw, _ := json.Marshal(hit)
		when, _ := time.Parse("20060102150405", hit.When)
		records = append(records, domain.ExternalRecord{
			ExternalID:  hit.RecordID + "|" + hit.FullName,
			URL:         hit.URL,
			Title:       hit.FullName,
			PublishedAt: when,
			RawMetadata: raw,
		})
	}
	return records, nil
}

func (c *GKGConnector) Normalize(record domain.ExternalRecord) (*domain.ThreatEvent, error) {
	var hit gkgHit
	if err := json.Unmarshal(record.RawMetadata, &hit); err != nil {
		return nil, err
	}
	if hit.Lat == 0 && hit.Lng == 0 {
		return nil, fmt.Errorf("gkg row has no city coordinate")
	}
	lat, lng := hit.Lat, hit.Lng
	when, whenErr := time.Parse("20060102150405", hit.When)
	return &domain.ThreatEvent{
		ID:               uuid.New(),
		Title:            hit.FullName,
		Description:      "Place named in a GDELT GKG city match from " + hit.Source,
		EventType:        "news_signal",
		Category:         "news",
		Severity:         "unknown",
		Confidence:       40,
		OccurredAt:       when,
		DetectedAt:       when,
		Latitude:         &lat,
		Longitude:        &lng,
		Country:          hit.Country,
		LocationDetails:  hit.FullName,
		Status:           "active",
		EventTimeUnknown: whenErr != nil || when.IsZero(),
	}, nil
}

func (c *GKGConnector) get(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "GlobePulse-Ingestion/1.0")
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, gkgMaxBytes+1))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("gkg HTTP %d", resp.StatusCode)
	}
	if len(body) > gkgMaxBytes {
		return nil, fmt.Errorf("gkg export larger than %d bytes", gkgMaxBytes)
	}
	return body, nil
}

func gkgFileURL(index string) string {
	for _, line := range strings.Split(index, "\n") {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		url := fields[len(fields)-1]
		if strings.Contains(url, ".gkg.csv.zip") {
			return url
		}
	}
	return ""
}

func hitsFromGKGZip(zipped []byte) ([]gkgHit, error) {
	reader, err := zip.NewReader(bytes.NewReader(zipped), int64(len(zipped)))
	if err != nil {
		return nil, err
	}
	var hits []gkgHit
	for _, file := range reader.File {
		rc, err := file.Open()
		if err != nil {
			return nil, err
		}
		scanner := bufio.NewScanner(rc)
		scanner.Buffer(make([]byte, 64*1024), 2<<20)
		for scanner.Scan() {
			if hit, ok := parseGKGLine(scanner.Text()); ok {
				hits = append(hits, hit)
			}
			if len(hits) >= gkgMaxEvents {
				break
			}
		}
		rc.Close()
		if err := scanner.Err(); err != nil {
			return hits, err
		}
		if len(hits) >= gkgMaxEvents {
			break
		}
	}
	return hits, nil
}

func parseGKGLine(line string) (gkgHit, bool) {
	cols := strings.Split(line, "\t")
	if len(cols) < 11 {
		return gkgHit{}, false
	}
	for _, block := range strings.Split(cols[10], ";") {
		parts := strings.Split(block, "#")
		if len(parts) < 6 || (parts[0] != "3" && parts[0] != "4") {
			continue
		}
		lat, latErr := strconv.ParseFloat(parts[4], 64)
		lng, lngErr := strconv.ParseFloat(parts[5], 64)
		if latErr != nil || lngErr != nil || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
			continue
		}
		if lat == 0 && lng == 0 {
			continue
		}
		name := parts[1]
		country := parts[2]
		if comma := strings.LastIndex(name, ","); comma >= 0 {
			country = strings.TrimSpace(name[comma+1:])
		}
		if name == "" {
			continue
		}
		return gkgHit{
			RecordID: cols[0],
			URL:      cols[4],
			Source:   cols[3],
			FullName: name,
			Country:  country,
			Lat:      lat,
			Lng:      lng,
			When:     cols[1],
		}, true
	}
	return gkgHit{}, false
}
