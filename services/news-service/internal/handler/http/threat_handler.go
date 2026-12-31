package http

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/global-news/news-service/internal/domain"
)

type ThreatLister interface {
	ListThreats(ctx context.Context, eventType, query string, limit, offset int) ([]domain.ThreatEvent, error)
}

type ThreatHandler struct {
	Lister ThreatLister
}

type threatResponse struct {
	ID              string     `json:"id"`
	Title           string     `json:"title"`
	Description     string     `json:"description"`
	EventType       string     `json:"event_type"`
	Category        string     `json:"category"`
	Severity        string     `json:"severity"`
	Confidence      float64    `json:"confidence"`
	OccurredAt      *time.Time `json:"occurred_at"`
	Latitude        *float64   `json:"latitude"`
	Longitude       *float64   `json:"longitude"`
	Country         string     `json:"country"`
	LocationDetails string     `json:"location_details"`
	Status          string     `json:"status"`
}

func NewThreatHandler(r *gin.Engine, lister ThreatLister) {
	handler := &ThreatHandler{Lister: lister}
	r.GET("/api/v1/threats", handler.List)
}

func (h *ThreatHandler) List(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	offset, _ := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	events, err := h.Lister.ListThreats(c.Request.Context(), c.Query("event_type"), c.Query("query"), limit, offset)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch threat events"})
		return
	}

	out := make([]threatResponse, 0, len(events))
	for _, event := range events {
		var occurred *time.Time
		if !event.EventTimeUnknown && !event.OccurredAt.IsZero() {
			t := event.OccurredAt
			occurred = &t
		}
		out = append(out, threatResponse{
			ID:              event.ID.String(),
			Title:           event.Title,
			Description:     event.Description,
			EventType:       event.EventType,
			Category:        event.Category,
			Severity:        event.Severity,
			Confidence:      event.Confidence,
			OccurredAt:      occurred,
			Latitude:        event.Latitude,
			Longitude:       event.Longitude,
			Country:         event.Country,
			LocationDetails: event.LocationDetails,
			Status:          event.Status,
		})
	}

	c.JSON(http.StatusOK, gin.H{"data": out, "meta": gin.H{"limit": limit, "offset": offset}})
}
