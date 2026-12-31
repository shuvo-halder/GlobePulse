package connectors

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGDACSConnector_FetchAndNormalize(t *testing.T) {
	body := `{
		"type":"FeatureCollection",
		"features":[
			{"type":"Feature","geometry":{"type":"Point","coordinates":[25.1,35.2]},"properties":{"eventtype":"EQ","eventid":10,"episodeid":1,"name":"Quake","description":"Quake near Crete","alertlevel":"Orange","country":"Greece, Turkey","fromdate":"2026-12-31T12:00:00","iscurrent":"true","url":{"report":"https://www.gdacs.org/report.aspx?eventid=10"}}},
			{"type":"Feature","geometry":{"type":"Point","coordinates":[0,0]},"properties":{"eventtype":"DR","eventid":11,"episodeid":1,"name":"Old drought","alertlevel":"Green","country":"","fromdate":"2026-01-01T00:00:00","iscurrent":"false","url":{"report":"https://www.gdacs.org/report.aspx?eventid=11"}}}
		]
	}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(body))
	}))
	defer server.Close()

	connector := NewGDACSConnector()
	connector.apiURL = server.URL
	records, err := connector.Fetch(context.Background())
	if err != nil {
		t.Fatalf("fetch: %v", err)
	}
	if len(records) != 2 || records[0].ExternalID != "gdacs-EQ-10-1" {
		t.Fatalf("expected current event first, got %+v", records)
	}
	event, err := connector.Normalize(records[0])
	if err != nil {
		t.Fatalf("normalize: %v", err)
	}
	if event.EventType != "earthquake" || event.Severity != "high" || event.Country != "Greece" {
		t.Fatalf("unexpected event: type=%s severity=%s country=%s", event.EventType, event.Severity, event.Country)
	}
	if event.Latitude == nil || *event.Latitude != 35.2 || event.Longitude == nil || *event.Longitude != 25.1 {
		t.Fatalf("coordinates swapped or lost: lat=%v lon=%v", event.Latitude, event.Longitude)
	}
}
