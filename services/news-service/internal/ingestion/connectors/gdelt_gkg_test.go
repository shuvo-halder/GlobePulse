package connectors

import "testing"

func TestParseGKGLineUsesCityCoordinate(t *testing.T) {
	line := stringsJoin()
	hit, ok := parseGKGLine(line)
	if !ok {
		t.Fatal("expected a city hit")
	}
	if hit.FullName != "Athens, Attica, Greece" || hit.Country != "Greece" {
		t.Fatalf("place %+v", hit)
	}
	if hit.Lat != 37.9838 || hit.Lng != 23.7275 {
		t.Fatalf("coord %+v", hit)
	}
	if hit.URL != "https://example.test/story" {
		t.Fatalf("url %s", hit.URL)
	}
}

func TestParseGKGLineSkipsCountryCentroid(t *testing.T) {
	line := "rec\t20261231120000\t1\texample.test\thttps://example.test/story\t\t\t\t\t\t1#Greece#GR##39#22#1#0"
	if _, ok := parseGKGLine(line); ok {
		t.Fatal("country-level GDELT point must not be plotted")
	}
}

func TestGKGFileURL(t *testing.T) {
	index := "123 456 http://data.gdeltproject.org/gdeltv2/20261231000000.export.CSV.zip\n123 456 http://data.gdeltproject.org/gdeltv2/20261231000000.gkg.csv.zip\n"
	if got := gkgFileURL(index); got != "http://data.gdeltproject.org/gdeltv2/20261231000000.gkg.csv.zip" {
		t.Fatalf("url %s", got)
	}
}

func stringsJoin() string {
	return "rec-1\t20261231120000\t1\texample.test\thttps://example.test/story\t\t\t\t\t\t1#Greece#GR##39.0#22.0#1#0;4#Athens, Attica, Greece#GR#GR02#37.9838#23.7275#123#10"
}
