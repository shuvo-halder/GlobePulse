package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/global-news/news-service/internal/config"
	"github.com/global-news/news-service/internal/enrichment"
	"github.com/global-news/news-service/internal/extraction"
	http_handler "github.com/global-news/news-service/internal/handler/http"
	"github.com/global-news/news-service/internal/handler/http/middleware"
	"github.com/global-news/news-service/internal/ingestion"
	"github.com/global-news/news-service/internal/ingestion/connectors"
	"github.com/global-news/news-service/internal/repository/postgres"
	redis_repo "github.com/global-news/news-service/internal/repository/redis"
	"github.com/global-news/news-service/internal/schema"
	"github.com/global-news/news-service/internal/service"
	"github.com/global-news/news-service/pkg/logger"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"go.uber.org/zap"
)

func main() {
	cfg, err := config.LoadConfig()
	if err != nil {
		cfg = &config.Config{
			Port:            "8080",
			AppEnv:          "development",
			DBHost:          "localhost",
			DBPort:          "5432",
			DBUser:          "devuser",
			DBPass:          "devpassword",
			DBName:          "globepulse",
			RedisAddr:       "localhost:6379",
			CacheTTLMinutes: 5,
		}
	}

	logger.InitLogger(cfg.AppEnv)
	defer func() {
		if logger.Log != nil {
			_ = logger.Log.Sync()
		}
	}()

	logger.Log.Info("Starting News Service...", zap.String("port", cfg.Port))

	// 1. Setup Database Connection
	dsn := fmt.Sprintf("host=%s port=%s user=%s password=%s dbname=%s sslmode=disable",
		cfg.DBHost, cfg.DBPort, cfg.DBUser, cfg.DBPass, cfg.DBName)

	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		logger.Log.Warn("Failed to connect to PostgreSQL with sqlx.Connect, attempting sqlx.Open", zap.Error(err))
		db, err = sqlx.Open("postgres", dsn)
		if err != nil {
			logger.Log.Error("Failed to open database connection", zap.Error(err))
		}
	}
	if db != nil {
		defer db.Close()
		if err := schema.Ensure(db); err != nil {
			logger.Log.Warn("schema ensure failed", zap.Error(err))
		}
	}

	// 2. Setup Scheduler and Ingestion Pipeline
	repo := postgres.NewIngestionRepository(db)

	intervalStr := os.Getenv("INGESTION_INTERVAL")
	interval, err := time.ParseDuration(intervalStr)
	if err != nil || interval == 0 {
		interval = 10 * time.Minute
	}

	pipeline := enrichment.NewPipeline(
		enrichment.NewProvenanceEnricher(),
		enrichment.NewGeoEnricher(),
		enrichment.NewMetadataEnricher(),
	)

	entityPipeline := extraction.NewPipeline(
		extraction.NewDeterministicExtractor(),
	)

	scheduler := ingestion.NewScheduler(repo, pipeline, interval)
	scheduler.SetEntityPipeline(entityPipeline)
	scheduler.Register(connectors.NewGDELTConnector())
	scheduler.Register(connectors.NewGKGConnector())
	scheduler.Register(connectors.NewUSGSConnector())
	if os.Getenv("RELIEFWEB_API_URL") != "" {
		scheduler.Register(connectors.NewReliefWebConnector())
	} else {
		logger.Log.Warn("ReliefWeb connector is off. v1 was decommissioned; set RELIEFWEB_API_URL after ReliefWeb approves an appname")
	}
	scheduler.Register(connectors.NewEONETConnector())
	scheduler.Register(connectors.NewGDACSConnector())

	// 3. Start Scheduler in Background
	ctx, cancel := context.WithCancel(context.Background())
	go scheduler.Start(ctx)

	// 4. Setup HTTP Router & Routes
	router := http_handler.NewRouter(cfg)

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	router.GET("/health/ingestion", func(c *gin.Context) {
		stats := scheduler.GetStats()

		status := "healthy"
		for _, stat := range stats {
			if s, ok := stat.(map[string]interface{}); ok {
				if s["consecutive_failures"].(int) > 3 {
					status = "degraded"
					break
				}
			}
		}

		c.JSON(http.StatusOK, gin.H{
			"status":     status,
			"connectors": stats,
		})
	})

	// Wire existing NewsHandler
	newsRepo := postgres.NewNewsRepository(db)
	cacheRepo := redis_repo.NewCacheRepository(cfg.RedisAddr, cfg.RedisPass)
	newsService := service.NewNewsService(newsRepo, cacheRepo, cfg.CacheTTLMinutes)
	http_handler.NewNewsHandler(router, newsService, middleware.RequireSession(cfg.JWTSecret, cfg.RedisAddr, cfg.RedisPass))
	http_handler.NewThreatHandler(router, repo)

	server := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: router,
	}

	// 5. Start Server
	go func() {
		logger.Log.Info("News service listening", zap.String("port", cfg.Port))
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Log.Fatal("Server error", zap.Error(err))
		}
	}()

	// 6. Graceful Shutdown
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	logger.Log.Info("Shutting down news-service gracefully...")

	cancel()

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		logger.Log.Error("HTTP server shutdown error", zap.Error(err))
	}

	logger.Log.Info("News service shutdown complete")
}
