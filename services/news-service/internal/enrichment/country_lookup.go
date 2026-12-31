package enrichment

import "strings"

type countryName struct {
	Match string
	Name  string
	ISO3  string
}

func lookupCountrySuffix(location string) (string, string, bool) {
	loc := strings.ToLower(strings.TrimSpace(location))
	if loc == "" {
		return "", "", false
	}
	for _, country := range countryCatalog {
		name := strings.ToLower(country.Match)
		if len(name) < 4 || len(loc) < len(name) || !strings.HasSuffix(loc, name) {
			continue
		}
		if len(loc) == len(name) {
			return country.Name, country.ISO3, true
		}
		switch loc[len(loc)-len(name)-1] {
		case ' ', ',', '-', '/':
			return country.Name, country.ISO3, true
		}
	}
	return "", "", false
}
