package enrichment

import "testing"

func TestLookupCountrySuffix(t *testing.T) {
	name, iso, ok := lookupCountrySuffix("45 km E of Hachinohe, Japan")
	if !ok || name != "Japan" || iso != "JPN" {
		t.Fatalf("japan: %q %q %v", name, iso, ok)
	}
	name, iso, ok = lookupCountrySuffix("Protests reported near Manila, Philippines")
	if !ok || name != "Philippines" || iso != "PHL" {
		t.Fatalf("philippines: %q %q %v", name, iso, ok)
	}
	if _, _, ok = lookupCountrySuffix("10km NE of Testville, CA"); ok {
		t.Fatal("US state abbreviation must not become a country")
	}
	if _, _, ok = lookupCountrySuffix("Unspecified international waters"); ok {
		t.Fatal("open water must stay unlabeled")
	}
	name, _, ok = lookupCountrySuffix("Border area, Papua New Guinea")
	if !ok || name != "Papua New Guinea" {
		t.Fatalf("longest name should win, got %q %v", name, ok)
	}
}
