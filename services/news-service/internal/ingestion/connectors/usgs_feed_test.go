package connectors

import "testing"

func TestUSGSConnector_UsesDayMagnitudeFeed(t *testing.T) {
	connector := NewUSGSConnector()
	if connector.apiURL != "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson" {
		t.Fatalf("USGS feed = %s", connector.apiURL)
	}
}
