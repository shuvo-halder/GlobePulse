package http_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/global-news/news-service/internal/config"
	"github.com/global-news/news-service/internal/domain"
	http_handler "github.com/global-news/news-service/internal/handler/http"
	types "github.com/global-news/shared-types"
)

type mockNewsUseCase struct {
	getNewsFunc        func(ctx context.Context, filter domain.NewsFilter) ([]types.NewsArticle, error)
	getArticleByIDFunc func(ctx context.Context, id string) (*types.NewsArticle, error)
	createArticleFunc  func(ctx context.Context, article *types.NewsArticle) error
}

func (m *mockNewsUseCase) GetNews(ctx context.Context, filter domain.NewsFilter) ([]types.NewsArticle, error) {
	if m.getNewsFunc != nil {
		return m.getNewsFunc(ctx, filter)
	}
	return []types.NewsArticle{}, nil
}

func (m *mockNewsUseCase) GetArticleByID(ctx context.Context, id string) (*types.NewsArticle, error) {
	if m.getArticleByIDFunc != nil {
		return m.getArticleByIDFunc(ctx, id)
	}
	return &types.NewsArticle{ID: id, Title: "Test Article"}, nil
}

func (m *mockNewsUseCase) CreateArticle(ctx context.Context, article *types.NewsArticle) error {
	if m.createArticleFunc != nil {
		return m.createArticleFunc(ctx, article)
	}
	return nil
}

func TestNewsHandler_Routes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{AppEnv: "test"}
	router := http_handler.NewRouter(cfg)

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	mockUC := &mockNewsUseCase{}
	http_handler.NewNewsHandler(router, mockUC, nil)

	// Test /health
	wHealth := httptest.NewRecorder()
	reqHealth, _ := http.NewRequest("GET", "/health", nil)
	router.ServeHTTP(wHealth, reqHealth)
	if wHealth.Code != http.StatusOK {
		t.Fatalf("expected /health to return 200, got %d", wHealth.Code)
	}

	// Test GET /api/v1/news
	wNews := httptest.NewRecorder()
	reqNews, _ := http.NewRequest("GET", "/api/v1/news", nil)
	router.ServeHTTP(wNews, reqNews)
	if wNews.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/news to return 200, got %d", wNews.Code)
	}

	// Test GET /api/v1/news/:id
	wByID := httptest.NewRecorder()
	reqByID, _ := http.NewRequest("GET", "/api/v1/news/article-123", nil)
	router.ServeHTTP(wByID, reqByID)
	if wByID.Code != http.StatusOK {
		t.Fatalf("expected GET /api/v1/news/article-123 to return 200, got %d", wByID.Code)
	}

	// Test POST /api/v1/news
	wPost := httptest.NewRecorder()
	body := `{"title":"Test","content":"Content"}`
	reqPost, _ := http.NewRequest("POST", "/api/v1/news", strings.NewReader(body))
	reqPost.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(wPost, reqPost)
	if wPost.Code != http.StatusCreated {
		t.Fatalf("expected POST /api/v1/news to return 201, got %d", wPost.Code)
	}
}
