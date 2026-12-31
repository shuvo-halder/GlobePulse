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
	"github.com/global-news/analytics-service/internal/config"
	"github.com/global-news/analytics-service/internal/event"
	http_handler "github.com/global-news/analytics-service/internal/handler/http"
	"github.com/global-news/analytics-service/internal/handler/http/middleware"
	"github.com/global-news/analytics-service/internal/repository/postgres"
	redis_repo "github.com/global-news/analytics-service/internal/repository/redis"
	"github.com/global-news/analytics-service/internal/rollup"
	"github.com/global-news/analytics-service/internal/service"
	"github.com/global-news/analytics-service/pkg/logger"
	"github.com/global-news/analytics-service/pkg/rabbitmq"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"go.uber.org/zap"
)

func main() {
	cfg, err := config.LoadConfig()
	if err != nil {
		cfg = &config.Config{
			Port:            "8084",
			AppEnv:          "development",
			DBHost:          "localhost",
			DBPort:          "5432",
			DBUser:          "devuser",
			DBPass:          "devpassword",
			DBName:          "globepulse",
			RedisAddr:       "localhost:6379",
			RabbitMQURL:     "amqp://guest:guest@rabbitmq:5672/",
			CacheTTLMinutes: 15,
		}
	}

	logger.InitLogger(cfg.AppEnv)
	defer func() {
		if logger.Log != nil {
			_ = logger.Log.Sync()
		}
	}()

	logger.Log.Info("Starting Analytics Service...", zap.String("port", cfg.Port))

	dsn := fmt.Sprintf("host=%s port=%s user=%s password=%s dbname=%s sslmode=disable",
		cfg.DBHost, cfg.DBPort, cfg.DBUser, cfg.DBPass, cfg.DBName)
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		logger.Log.Warn("Failed to connect to PostgreSQL with sqlx.Connect, trying sqlx.Open", zap.Error(err))
		db, err = sqlx.Open("postgres", dsn)
		if err != nil {
			logger.Log.Error("Failed to open database connection", zap.Error(err))
		}
	}
	if db != nil {
		defer db.Close()
	}

	analyticsRepo := postgres.NewAnalyticsRepository(db)
	cacheRepo := redis_repo.NewCacheRepository(cfg.RedisAddr, cfg.RedisPass)
	analyticsService := service.NewAnalyticsService(analyticsRepo, cacheRepo, cfg.CacheTTLMinutes)

	consumerCtx, consumerCancel := context.WithCancel(context.Background())
	defer consumerCancel()
	rollup.Start(consumerCtx, db)

	if cfg.RabbitMQURL != "" {
		rmqClient, err := rabbitmq.NewRabbitMQClient(cfg.RabbitMQURL)
		if err != nil {
			logger.Log.Warn("Failed to connect to RabbitMQ, event consumer not started", zap.Error(err))
		} else {
			defer rmqClient.Close()
			consumer := event.NewConsumer(rmqClient, analyticsService)
			queueName := os.Getenv("ANALYTICS_QUEUE")
			if queueName == "" {
				queueName = "analytics_events"
			}
			go func() {
				if err := consumer.StartConsuming(consumerCtx, queueName); err != nil {
					logger.Log.Warn("RabbitMQ consumer stopped", zap.Error(err))
				}
			}()
		}
	}

	// Setup Router & Handlers
	router := http_handler.NewRouter(cfg)
	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	http_handler.NewAnalyticsHandler(router, analyticsService, middleware.RequireSession(cfg.JWTSecret, cfg.RedisAddr, cfg.RedisPass))

	srv := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: router,
	}

	go func() {
		logger.Log.Info("Analytics service listening", zap.String("port", cfg.Port))
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Log.Fatal("Server error", zap.Error(err))
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	logger.Log.Info("Shutting down analytics-service gracefully...")

	// Cancel consumer
	consumerCancel()

	// Shutdown HTTP server
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		logger.Log.Error("Server forced to shutdown", zap.Error(err))
	}

	logger.Log.Info("Analytics service shutdown complete")
}
