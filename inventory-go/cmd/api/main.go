package main

import (
	"context"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"stockly/inventory-go/internal/config"
	httpapi "stockly/inventory-go/internal/http"
	"stockly/inventory-go/internal/repository"
	"stockly/inventory-go/internal/service"
)

func main() {
	cfg := config.Load()
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	var repo repository.Repository
	if cfg.DatabaseURL != "" {
		pgRepo, err := repository.NewPostgresRepository(ctx, cfg.DatabaseURL)
		if err != nil {
			log.Fatalf("failed to connect to PostgreSQL: %v", err)
		}
		defer pgRepo.Close()
		repo = pgRepo
		log.Println("inventory-go: connected to PostgreSQL (schema: inventory)")
	} else {
		repo = repository.NewMemoryRepository()
		log.Println("inventory-go: running with in-memory repository (no DATABASE_URL)")
	}

	svc := service.NewInventoryService(repo, cfg.LowStockWebhookURL)
	h := httpapi.NewHandler(svc)

	mux := http.NewServeMux()
	h.RegisterRoutes(mux)

	wrapped := httpapi.Recovery(
		httpapi.RequestID(
			httpapi.Logging(
				httpapi.CORS(cfg.AllowedOrigins)(mux),
			),
		),
	)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           wrapped,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("inventory-go listening on :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
