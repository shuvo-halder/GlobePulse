package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/global-news/news-service/internal/domain"
	"github.com/global-news/news-service/internal/ingestion"
	"github.com/google/uuid"
)

const gdacsCap = 40

type GDACSConnector struct {
	client *ingestion.HTTPClient
	apiURL string
}

func NewGDACSConnector() *GDACSConnector {
	return &GDACSConnector{
		client: ingestion.NewHTTPClient(20*time.Second, 3),
		apiURL: "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ,TC,FL,VO,WF,DR",
	}
}

func (c *GDACSConnector) Name() string       { return "GDACS" }
func (c *GDACSConnector) SourceType() string { return "api" }
func (c *GDACSConnector) BaseURL() string    { return "https://www.gdacs.org" }

type gdacsFeature struct {
	Geometry struct {
		Type        string    `json:"type"`
		Coordinates []float64 `json:"coordinates"`
	} `json:"geometry"`
	Properties struct {
		EventType   string `json:"eventtype"`
		EventID     int    `json:"eventid"`
		EpisodeID   int    `json:"episodeid"`
		Name        string `json:"name"`
		Description string `json:"description"`
		AlertLevel  string `json:"alertlevel"`
		Country     string `json:"country"`
		FromDate    string `json:"fromdate"`
		IsCurrent   string `json:"iscurrent"`
		URL         struct {
			Report string `json:"report"`
		} `json:"url"`
	} `json:"properties"`
}

func (c *GDACSConnector) Fetch(ctx context.Context) ([]domain.ExternalRecord, error) {
	body, err := c.client.Get(ctx, c.apiURL)
	if err != nil {
		return nil, err
	}
	var payload struct {
		Features []gdacsFeature `json:"features"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("failed to parse GDACS geojson: %w", err)
	}

	current := make([]gdacsFeature, 0)
	other := make([]gdacsFeature, 0)
	for _, feature := range payload.Features {
		if strings.EqualFold(feature.Properties.IsCurrent, "true") {
			current = append(current, feature)
			continue
		}
		other = append(other, feature)
	}
	ordered := append(current, other...)
	if len(ordered) > gdacsCap {
		ordered = ordered[:gdacsCap]
	}

	records := make([]domain.ExternalRecord, 0, len(ordered))
	for _, feature := range ordered {
		props := feature.Properties
		if props.EventID == 0 {
			continue
		}
		raw, _ := json.Marshal(feature)
		externalID := fmt.Sprintf("gdacs-%s-%d-%d", props.EventType, props.EventID, props.EpisodeID)
		published := time.Time{}
		if parsed, err := time.Parse("2006-01-02T15:04:05", props.FromDate); err == nil {
			published = parsed
		} else if parsed, err := time.Parse(time.RFC3339, props.FromDate); err == nil {
			published = parsed
		}
		title := props.Name
		if title == "" {
			title = props.Description
		}
		records = append(records, domain.ExternalRecord{
			ExternalID:  externalID,
			URL:         props.URL.Report,
			Title:       title,
			PublishedAt: published,
			RawMetadata: raw,
		})
	}
	return records, nil
}

func (c *GDACSConnector) Normalize(record domain.ExternalRecord) (*domain.ThreatEvent, error) {
	var feature gdacsFeature
	if err := json.Unmarshal(record.RawMetadata, &feature); err != nil {
		return nil, err
	}
	if !strings.EqualFold(feature.Geometry.Type, "Point") || len(feature.Geometry.Coordinates) < 2 {
		return nil, fmt.Errorf("missing coordinates for %s", record.ExternalID)
	}
	lon := feature.Geometry.Coordinates[0]
	lat := feature.Geometry.Coordinates[1]
	if lat < -90 || lat > 90 || lon < -180 || lon > 180 {
		return nil, fmt.Errorf("invalid coordinates for %s", record.ExternalID)
	}

	props := feature.Properties
	eventType := gdacsEventType(props.EventType)
	severity := "unknown"
	switch strings.ToLower(props.AlertLevel) {
	case "red":
		severity = "critical"
	case "orange":
		severity = "high"
	case "green":
		severity = "low"
	}

	country := strings.TrimSpace(props.Country)
	if idx := strings.Index(country, ","); idx >= 0 {
		country = strings.TrimSpace(country[:idx])
	}

	occurred := record.PublishedAt
	unknownTime := occurred.IsZero()
	detected := occurred
	if unknownTime {
		detected = time.Now().UTC()
	}
	title := record.Title
	if title == "" {
		title = props.Name
	}

	return &domain.ThreatEvent{
		ID:               uuid.New(),
		Title:            title,
		Description:      props.Description,
		EventType:        eventType,
		Category:         "natural_disaster",
		Severity:         severity,
		Confidence:       85,
		OccurredAt:       occurred,
		DetectedAt:       detected,
		Latitude:         &lat,
		Longitude:        &lon,
		Country:          country,
		LocationDetails:  props.Country,
		Status:           "active",
		HasNoLocation:    false,
		EventTimeUnknown: unknownTime,
	}, nil
}

func gdacsEventType(code string) string {
	switch strings.ToUpper(code) {
	case "EQ":
		return "earthquake"
	case "TC":
		return "tropical_cyclone"
	case "FL":
		return "flood"
	case "VO":
		return "volcano"
	case "WF":
		return "wildfire"
	case "DR":
		return "drought"
	default:
		if code == "" {
			return "disaster"
		}
		return strings.ToLower(code)
	}
}
