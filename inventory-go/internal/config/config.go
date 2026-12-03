package config

import (
	"os"
	"strings"
)

type Config struct {
	Port                  string
	DatabaseURL           string
	InternalServiceSecret string
	LowStockWebhookURL    string
	AllowedOrigins        []string
}

func Load() Config {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	originsRaw := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS"))
	var origins []string
	if originsRaw == "" {
		origins = []string{"http://localhost:3000", "http://127.0.0.1:3000"}
	} else {
		for _, part := range strings.Split(originsRaw, ",") {
			if trimmed := strings.TrimSpace(part); trimmed != "" {
				origins = append(origins, trimmed)
			}
		}
	}

	dbURL := strings.TrimSpace(os.Getenv("SUPABASE_DB_URL"))
	if dbURL == "" {
		dbURL = strings.TrimSpace(os.Getenv("DATABASE_URL"))
	}

	return Config{
		Port:                  port,
		DatabaseURL:           dbURL,
		InternalServiceSecret: strings.TrimSpace(os.Getenv("INTERNAL_SERVICE_SECRET")),
		LowStockWebhookURL:    strings.TrimSpace(os.Getenv("LOW_STOCK_WEBHOOK_URL")),
		AllowedOrigins:        origins,
	}
}
