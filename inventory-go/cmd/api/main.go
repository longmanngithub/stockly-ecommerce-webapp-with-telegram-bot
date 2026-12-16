package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"stockly/inventory-go/internal/config"
	httpapi "stockly/inventory-go/internal/http"
	"stockly/inventory-go/internal/repository"
	"stockly/inventory-go/internal/service"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	cfg := config.Load()
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	var repo repository.Repository
	if cfg.DatabaseURL != "" {
		pgRepo, err := repository.NewPostgresRepository(ctx, cfg.DatabaseURL)
		if err != nil {
			logger.Error("postgres_connection_failed", "error", err.Error())
			os.Exit(1)
		}
		defer pgRepo.Close()
		repo = pgRepo
		logger.Info("postgres_connected", "schema", "inventory")
	} else {
		repo = repository.NewMemoryRepository()
		logger.Warn("memory_repository_active", "reason", "DATABASE_URL not set")
	}

	metrics := &httpapi.MetricsCollector{}
	limiter := httpapi.NewRateLimiter(1200, 200)
	svc := service.NewInventoryService(repo, cfg.LowStockWebhookURL)
	h := httpapi.NewHandler(svc, cfg.InternalServiceSecret, metrics)

	mux := http.NewServeMux()
	h.RegisterRoutes(mux)

	wrapped := httpapi.Recovery(logger)(
		httpapi.RequestID(
			httpapi.StructuredLogging(logger, metrics)(
				httpapi.CORS(cfg.AllowedOrigins)(
					httpapi.MaxBodyBytes(1 << 20)(
						httpapi.RateLimitWithInternalSecret(limiter, cfg.InternalServiceSecret)(mux),
					),
				),
			),
		),
	)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           wrapped,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("server_listening", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("server_error", "error", err.Error())
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	logger.Info("server_shutdown_complete")
}
