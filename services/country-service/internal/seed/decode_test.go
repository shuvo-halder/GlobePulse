package seed

import "testing"

func TestEmbeddedCountrySnapshot(t *testing.T) {
	rows, err := decodeCountries(embedded)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) < 200 {
		t.Fatalf("expected the mledoze snapshot, got %d rows", len(rows))
	}
	found := false
	for _, row := range rows {
		if row.Code == "GRC" && row.Name == "Greece" && row.Lat > 30 && row.Lng > 15 {
			found = true
		}
	}
	if !found {
		t.Fatal("Greece missing from snapshot")
	}
}
