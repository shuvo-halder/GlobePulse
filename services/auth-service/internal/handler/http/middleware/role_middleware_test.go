package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	types "github.com/global-news/shared-types"
)

func TestRequireRole(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/admin", func(c *gin.Context) {
		c.Set("role", types.RoleAdmin)
	}, RequireRole(types.RoleAdmin), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})
	router.GET("/user", func(c *gin.Context) {
		c.Set("role", types.RoleUser)
	}, RequireRole(types.RoleAdmin), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	admin := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	router.ServeHTTP(admin, req)
	if admin.Code != http.StatusNoContent {
		t.Fatalf("admin status %d", admin.Code)
	}

	user := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/user", nil)
	router.ServeHTTP(user, req)
	if user.Code != http.StatusForbidden {
		t.Fatalf("user status %d", user.Code)
	}
}
