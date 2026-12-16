package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"stockly/integrations-go/internal/crypto"
	httpapi "stockly/integrations-go/internal/http"
	"stockly/integrations-go/internal/store"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8095"
	}
	appEnv := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	isProd := appEnv == "production" || appEnv == "prod"

	vault, err := crypto.NewVault(os.Getenv("INTEGRATIONS_MASTER_KEY"), isProd)
	if err != nil {
		logger.Error("vault_init_failed", "error", err.Error())
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	dsn := strings.TrimSpace(os.Getenv("SUPABASE_DB_URL"))
	if dsn == "" {
		dsn = strings.TrimSpace(os.Getenv("DATABASE_URL"))
	}

	var st store.Store
	if dsn != "" {
		pgStore, err := store.NewPostgresStore(ctx, dsn, vault)
		if err != nil {
			logger.Error("postgres_connection_failed", "error", err.Error())
			os.Exit(1)
		}
		defer pgStore.Close()
		st = pgStore
		logger.Info("postgres_connected", "schema", "integrations")
	} else {
		st = store.NewMemoryStore()
		logger.Warn("memory_store_active", "reason", "DATABASE_URL not set")
	}

	redisAddr := strings.TrimSpace(os.Getenv("REDIS_URL"))
	if redisAddr == "" {
		redisHost := strings.TrimSpace(os.Getenv("REDIS_HOST"))
		redisPort := strings.TrimSpace(os.Getenv("REDIS_PORT"))
		if redisPort == "" {
			redisPort = "6379"
		}
		if redisHost != "" {
			redisAddr = redisHost + ":" + redisPort
		}
	}

	internalSecret := os.Getenv("INTERNAL_SERVICE_SECRET")
	h := httpapi.NewHandler(st, internalSecret, isProd, redisAddr)
	mux := http.NewServeMux()
	h.RegisterRoutes(mux)

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      20 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("server_listening", "port", port)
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
