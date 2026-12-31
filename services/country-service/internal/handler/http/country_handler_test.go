package http_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/global-news/country-service/internal/config"
	"github.com/global-news/country-service/internal/domain"
	http_handler "github.com/global-news/country-service/internal/handler/http"
	types "github.com/global-news/shared-types"
)

type mockCountryUseCase struct {
	getCountriesFunc      func(ctx context.Context, filter domain.CountryFilter) ([]types.Country, error)
	getCountryDetailsFunc func(ctx context.Context, code string) (*types.Country, error)
	getRankingsFunc       func(ctx context.Context, criteria string, limit int) ([]types.Country, error)
}

func (m *mockCountryUseCase) GetCountries(ctx context.Context, filter domain.CountryFilter) ([]types.Country, error) {
	if m.getCountriesFunc != nil {
		return m.getCountriesFunc(ctx, filter)
	}
	return []types.Country{{CountryCode: "US", Name: "United States"}}, nil
}

func (m *mockCountryUseCase) GetCountryDetails(ctx context.Context, code string) (*types.Country, error) {
	if m.getCountryDetailsFunc != nil {
		return m.getCountryDetailsFunc(ctx, code)
	}
	return &types.Country{CountryCode: code, Name: "Test Country"}, nil
}

func (m *mockCountryUseCase) GetRankings(ctx context.Context, criteria string, limit int) ([]types.Country, error) {
	if m.getRankingsFunc != nil {
		return m.getRankingsFunc(ctx, criteria, limit)
	}
	return []types.Country{{CountryCode: "US", Name: "United States"}}, nil
}

func TestCountryHandler_Routes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{AppEnv: "test"}
	router := http_handler.NewRouter(cfg)

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	mockUC := &mockCountryUseCase{}
	http_handler.NewCountryHandler(router, mockUC, nil)

	// Test GET /health
	wHealth := httptest.NewRecorder()
	reqHealth, _ := http.NewRequest("GET", "/health", nil)
	router.ServeHTTP(wHealth, reqHealth)
	if wHealth.Code != http.StatusOK {
		t.Fatalf("expected /health to return 200, got %d", wHealth.Code)
	}

	// Test GET /api/v1/countries
	wList := httptest.NewRecorder()
	reqList, _ := http.NewRequest("GET", "/api/v1/countries", nil)
	router.ServeHTTP(wList, reqList)
	if wList.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/countries to return 200, got %d", wList.Code)
	}

	// Test GET /api/v1/countries/:code
	wDetails := httptest.NewRecorder()
	reqDetails, _ := http.NewRequest("GET", "/api/v1/countries/US", nil)
	router.ServeHTTP(wDetails, reqDetails)
	if wDetails.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/countries/US to return 200, got %d", wDetails.Code)
	}

	// Test GET /api/v1/countries/rankings/:criteria
	wRank := httptest.NewRecorder()
	reqRank, _ := http.NewRequest("GET", "/api/v1/countries/rankings/risk", nil)
	router.ServeHTTP(wRank, reqRank)
	if wRank.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/countries/rankings/risk to return 200, got %d", wRank.Code)
	}
}
