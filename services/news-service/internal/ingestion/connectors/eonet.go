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

type EONETConnector struct {
	client *ingestion.HTTPClient
	apiURL string
}

func NewEONETConnector() *EONETConnector {
	return &EONETConnector{
		client: ingestion.NewHTTPClient(15*time.Second, 3),
		apiURL: "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=80",
	}
}

func (c *EONETConnector) Name() string       { return "NASA EONET" }
func (c *EONETConnector) SourceType() string { return "api" }
func (c *EONETConnector) BaseURL() string    { return "https://eonet.gsfc.nasa.gov" }

type eonetEvent struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Link        string `json:"link"`
	Categories  []struct {
		ID    string `json:"id"`
		Title string `json:"title"`
	} `json:"categories"`
	Geometry []struct {
		Date        string    `json:"date"`
		Type        string    `json:"type"`
		Coordinates []float64 `json:"coordinates"`
	} `json:"geometry"`
}

func (c *EONETConnector) Fetch(ctx context.Context) ([]domain.ExternalRecord, error) {
	body, err := c.client.Get(ctx, c.apiURL)
	if err != nil {
		return nil, err
	}
	var payload struct {
		Events []eonetEvent `json:"events"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("failed to parse EONET events: %w", err)
	}

	records := make([]domain.ExternalRecord, 0, len(payload.Events))
	for _, event := range payload.Events {
		if event.ID == "" || isPrescribedFire(event.Title) {
			continue
		}
		raw, _ := json.Marshal(event)
		published := time.Time{}
		if len(event.Geometry) > 0 {
			if parsed, err := time.Parse(time.RFC3339, event.Geometry[len(event.Geometry)-1].Date); err == nil {
				published = parsed
			}
		}
		records = append(records, domain.ExternalRecord{
			ExternalID:  event.ID,
			URL:         event.Link,
			Title:       event.Title,
			PublishedAt: published,
			RawMetadata: raw,
		})
	}
	return records, nil
}

func isPrescribedFire(title string) bool {
	t := strings.ToLower(title)
	return strings.Contains(t, "prescribed")
}

func (c *EONETConnector) Normalize(record domain.ExternalRecord) (*domain.ThreatEvent, error) {
	var event eonetEvent
	if err := json.Unmarshal(record.RawMetadata, &event); err != nil {
		return nil, err
	}
	var lat, lon float64
	found := false
	for i := len(event.Geometry) - 1; i >= 0; i-- {
		geom := event.Geometry[i]
		if !strings.EqualFold(geom.Type, "Point") || len(geom.Coordinates) < 2 {
			continue
		}
		lon = geom.Coordinates[0]
		lat = geom.Coordinates[1]
		found = true
		break
	}
	if !found || lat < -90 || lat > 90 || lon < -180 || lon > 180 {
		return nil, fmt.Errorf("missing coordinates for EONET event %s", event.ID)
	}

	category := "natural_event"
	eventType := "natural_event"
	if len(event.Categories) > 0 {
		if event.Categories[0].ID != "" {
			eventType = event.Categories[0].ID
		}
		if event.Categories[0].Title != "" {
			category = event.Categories[0].Title
		}
	}
	severity := "low"
	switch eventType {
	case "volcanoes", "severeStorms":
		severity = "high"
	case "wildfires", "floods", "earthquakes", "drought":
		severity = "medium"
	}

	occurred := record.PublishedAt
	unknownTime := occurred.IsZero()
	detected := occurred
	if unknownTime {
		detected = time.Now().UTC()
	}

	return &domain.ThreatEvent{
		ID:               uuid.New(),
		Title:            event.Title,
		Description:      event.Description,
		EventType:        eventType,
		Category:         category,
		Severity:         severity,
		Confidence:       90,
		OccurredAt:       occurred,
		DetectedAt:       detected,
		Latitude:         &lat,
		Longitude:        &lon,
		LocationDetails:  event.Title,
		Status:           "open",
		HasNoLocation:    false,
		EventTimeUnknown: unknownTime,
	}, nil
}
