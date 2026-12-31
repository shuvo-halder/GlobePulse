package enrichment

import (
	"context"
	"encoding/json"

	"github.com/global-news/news-service/internal/domain"
)

type GeoEnricher struct{}

func NewGeoEnricher() *GeoEnricher {
	return &GeoEnricher{}
}

func (e *GeoEnricher) Name() string {
	return "GeoEnricher"
}

func (e *GeoEnricher) Enrich(ctx context.Context, record domain.ExternalRecord, event *domain.ThreatEvent) error {
	var meta map[string]interface{}
	if len(event.Metadata) > 0 {
		if err := json.Unmarshal(event.Metadata, &meta); err != nil {
			meta = make(map[string]interface{})
		}
	} else {
		meta = make(map[string]interface{})
	}

	geoMeta := map[string]interface{}{}
	if existing, ok := meta["geo"]; ok {
		if geoMap, isMap := existing.(map[string]interface{}); isMap {
			geoMeta = geoMap
		}
	}

	// 1. Authoritative Coordinate Validation
	hasValidCoordinates := false
	if !event.HasNoLocation && event.Latitude != nil && event.Longitude != nil {
		lat := *event.Latitude
		lon := *event.Longitude
		if lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 {
			hasValidCoordinates = true
		}
	}

	if !hasValidCoordinates {
		// Strict invariant: Unknown coordinates MUST be nil. Never use 0,0 as sentinel.
		event.Latitude = nil
		event.Longitude = nil
		event.HasNoLocation = true
	}

	// 2. Country label from the place string. Never invent coordinates.
	if event.Country == "" && event.LocationDetails != "" {
		if name, iso, ok := lookupCountrySuffix(event.LocationDetails); ok {
			event.Country = name
			geoMeta["iso_country_code"] = iso
			geoMeta["country_source"] = "heuristic"
		}
	}

	// 3. Location Confidence Determination
	if hasValidCoordinates {
		// If valid coordinates exist, confidence is exact (unless explicitly marked approximate upstream)
		if currentConf, ok := geoMeta["location_confidence"].(string); !ok || currentConf != "approximate" {
			geoMeta["location_confidence"] = "exact"
		}
	} else if event.Country != "" {
		// Resolved only to country level without exact coordinates
		geoMeta["location_confidence"] = "country"
	} else if currentConf, ok := geoMeta["location_confidence"].(string); ok && currentConf == "approximate" {
		geoMeta["location_confidence"] = "approximate"
	} else {
		// No reliable location
		geoMeta["location_confidence"] = "unknown"
	}

	meta["geo"] = geoMeta

	b, err := json.Marshal(meta)
	if err == nil {
		event.Metadata = b
	}

	return nil
}
