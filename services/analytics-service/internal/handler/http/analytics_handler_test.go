package http_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/global-news/analytics-service/internal/config"
	http_handler "github.com/global-news/analytics-service/internal/handler/http"
	types "github.com/global-news/shared-types"
)

type mockAnalyticsUseCase struct {
	processEventFunc      func(ctx context.Context, event *types.AnalyticsEvent) error
	getCountryMetricsFunc func(ctx context.Context, countryCode string, startDate, endDate time.Time) ([]types.CountryMetrics, error)
	getGlobalMetricsFunc  func(ctx context.Context, date time.Time) ([]types.CountryMetrics, error)
	getHeatmapDataFunc    func(ctx context.Context, date time.Time) ([]types.HeatmapData, error)
}

func (m *mockAnalyticsUseCase) ProcessEvent(ctx context.Context, event *types.AnalyticsEvent) error {
	if m.processEventFunc != nil {
		return m.processEventFunc(ctx, event)
	}
	return nil
}

func (m *mockAnalyticsUseCase) GetCountryMetrics(ctx context.Context, countryCode string, startDate, endDate time.Time) ([]types.CountryMetrics, error) {
	if m.getCountryMetricsFunc != nil {
		return m.getCountryMetricsFunc(ctx, countryCode, startDate, endDate)
	}
	return []types.CountryMetrics{{CountryCode: countryCode, TotalEvents: 10, AvgSentiment: 0.5}}, nil
}

func (m *mockAnalyticsUseCase) GetGlobalMetrics(ctx context.Context, date time.Time) ([]types.CountryMetrics, error) {
	if m.getGlobalMetricsFunc != nil {
		return m.getGlobalMetricsFunc(ctx, date)
	}
	return []types.CountryMetrics{{CountryCode: "GLOBAL", TotalEvents: 50, AvgSentiment: 0.2}}, nil
}

func (m *mockAnalyticsUseCase) GetHeatmapData(ctx context.Context, date time.Time) ([]types.HeatmapData, error) {
	if m.getHeatmapDataFunc != nil {
		return m.getHeatmapDataFunc(ctx, date)
	}
	return []types.HeatmapData{{Lat: 38.0, Lng: -97.0, Intensity: 15.0}}, nil
}

func TestAnalyticsHandler_Routes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{AppEnv: "test"}
	router := http_handler.NewRouter(cfg)

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	mockUC := &mockAnalyticsUseCase{}
	http_handler.NewAnalyticsHandler(router, mockUC, nil)

	// Test GET /health
	wHealth := httptest.NewRecorder()
	reqHealth, _ := http.NewRequest("GET", "/health", nil)
	router.ServeHTTP(wHealth, reqHealth)
	if wHealth.Code != http.StatusOK {
		t.Fatalf("expected /health to return 200, got %d", wHealth.Code)
	}

	// Test GET /api/v1/analytics/country/:code
	wCountry := httptest.NewRecorder()
	reqCountry, _ := http.NewRequest("GET", "/api/v1/analytics/country/US", nil)
	router.ServeHTTP(wCountry, reqCountry)
	if wCountry.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/analytics/country/US to return 200, got %d", wCountry.Code)
	}

	// Test GET /api/v1/analytics/global
	wGlobal := httptest.NewRecorder()
	reqGlobal, _ := http.NewRequest("GET", "/api/v1/analytics/global", nil)
	router.ServeHTTP(wGlobal, reqGlobal)
	if wGlobal.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/analytics/global to return 200, got %d", wGlobal.Code)
	}

	// Test GET /api/v1/analytics/heatmap
	wHeatmap := httptest.NewRecorder()
	reqHeatmap, _ := http.NewRequest("GET", "/api/v1/analytics/heatmap", nil)
	router.ServeHTTP(wHeatmap, reqHeatmap)
	if wHeatmap.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/analytics/heatmap to return 200, got %d", wHeatmap.Code)
	}
}
