package seed

import "testing"

func TestParseWorldBank(t *testing.T) {
	body := []byte(`[{"page":1,"pages":1},[{"countryiso3code":"GRC","value":10400000},{"countryiso3code":"AFE","value":100},{"countryiso3code":"USA","value":null},{"countryiso3code":"","value":5}]]`)
	rows, err := parseWorldBank(body)
	if err != nil {
		t.Fatal(err)
	}
	if rows["GRC"] != 10400000 || rows["AFE"] != 100 {
		t.Fatalf("rows %#v", rows)
	}
	if _, ok := rows["USA"]; ok {
		t.Fatal("null population should be skipped")
	}
}
