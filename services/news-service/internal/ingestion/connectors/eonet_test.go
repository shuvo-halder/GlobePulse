package connectors

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestEONETConnector_SkipsPrescribedAndKeepsPoint(t *testing.T) {
	body := `{
		"events": [
			{"id":"EONET_RX","title":"Prescribed Fire Rx Newton","link":"https://eonet.gsfc.nasa.gov/api/v3/events/EONET_RX","categories":[{"id":"wildfires","title":"Wildfires"}],"geometry":[{"date":"2026-12-19T11:11:00Z","type":"Point","coordinates":[-93.79,31.12]}]},
			{"id":"EONET_VOL","title":"Kilauea","link":"https://eonet.gsfc.nasa.gov/api/v3/events/EONET_VOL","categories":[{"id":"volcanoes","title":"Volcanoes"}],"geometry":[{"date":"2026-12-30T00:00:00Z","type":"Point","coordinates":[-155.29,19.40]}]}
		]
	}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body))
	}))
	defer server.Close()

	connector := NewEONETConnector()
	connector.apiURL = server.URL
	records, err := connector.Fetch(context.Background())
	if err != nil {
		t.Fatalf("fetch: %v", err)
	}
	if len(records) != 1 || records[0].ExternalID != "EONET_VOL" {
		t.Fatalf("expected only the volcano, got %+v", records)
	}
	event, err := connector.Normalize(records[0])
	if err != nil {
		t.Fatalf("normalize: %v", err)
	}
	if event.EventType != "volcanoes" || event.Severity != "high" {
		t.Fatalf("unexpected classification: %+v", event)
	}
	if event.Latitude == nil || *event.Latitude != 19.40 || event.Longitude == nil || *event.Longitude != -155.29 {
		t.Fatalf("coordinates not preserved: lat=%v lon=%v", event.Latitude, event.Longitude)
	}
	if event.HasNoLocation {
		t.Fatal("EONET point must keep its coordinates")
	}
}
