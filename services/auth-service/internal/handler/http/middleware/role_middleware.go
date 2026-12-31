package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"
	types "github.com/global-news/shared-types"
)

func RequireRole(allowed ...types.Role) gin.HandlerFunc {
	permitted := make(map[string]struct{}, len(allowed))
	for _, role := range allowed {
		permitted[string(role)] = struct{}{}
	}
	return func(c *gin.Context) {
		if _, ok := permitted[roleOf(c.Get("role"))]; !ok {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "forbidden"})
			return
		}
		c.Next()
	}
}

func roleOf(raw any, ok bool) string {
	if !ok || raw == nil {
		return ""
	}
	switch role := raw.(type) {
	case types.Role:
		return string(role)
	case string:
		return role
	default:
		return ""
	}
}
