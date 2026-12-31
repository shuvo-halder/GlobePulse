package http_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/global-news/news-service/internal/config"
	"github.com/global-news/news-service/internal/domain"
	http_handler "github.com/global-news/news-service/internal/handler/http"
	"github.com/google/uuid"
)

type mockThreatLister struct{}

func (m mockThreatLister) ListThreats(ctx context.Context, eventType, query string, limit, offset int) ([]domain.ThreatEvent, error) {
	lat, lng := 37.79, 19.78
	return []domain.ThreatEvent{{
		ID:         uuid.MustParse("11111111-1111-1111-1111-111111111111"),
		Title:      "M 4.7 - Greece",
		EventType:  "earthquake",
		Severity:   "moderate",
		Latitude:   &lat,
		Longitude:  &lng,
		Country:    "Greece",
		OccurredAt: time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC),
	}}, nil
}

func TestThreatHandler_List(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := http_handler.NewRouter(&config.Config{AppEnv: "test"})
	http_handler.NewThreatHandler(router, mockThreatLister{})

	rec := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/threats?limit=10", nil)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "Greece") {
		t.Fatalf("expected event payload, got %s", rec.Body.String())
	}
}
