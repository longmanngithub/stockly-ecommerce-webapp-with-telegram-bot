package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type ctxKey string

const requestIDKey ctxKey = "request_id"

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func RequestIDFromContext(ctx context.Context) string {
	if v, ok := ctx.Value(requestIDKey).(string); ok && v != "" {
		return v
	}
	return ""
}

type MetricsCollector struct {
	TotalRequests atomic.Int64
	TotalErrors   atomic.Int64
	DurationMsSum atomic.Int64
}

func RequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reqID := r.Header.Get("X-Request-ID")
		if reqID == "" {
			var b [8]byte
			_, _ = rand.Read(b[:])
			reqID = hex.EncodeToString(b[:])
		}
		w.Header().Set("X-Request-ID", reqID)
		ctx := context.WithValue(r.Context(), requestIDKey, reqID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func StructuredLogging(logger *slog.Logger, metrics *MetricsCollector) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(rec, r)
			durMs := time.Since(start).Milliseconds()

			if metrics != nil {
				metrics.TotalRequests.Add(1)
				metrics.DurationMsSum.Add(durMs)
				if rec.status >= 500 {
					metrics.TotalErrors.Add(1)
				}
			}

			if logger != nil {
				logger.Info("http_request",
					"service", "inventory-go",
					"request_id", RequestIDFromContext(r.Context()),
					"method", r.Method,
					"path", r.URL.Path,
					"status", rec.status,
					"duration_ms", durMs,
					"remote_ip", clientIP(r),
				)
			}
		})
	}
}

func Recovery(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if rec := recover(); rec != nil {
					if logger != nil {
						logger.Error("panic_recovered",
							"request_id", RequestIDFromContext(r.Context()),
							"panic", fmt.Sprint(rec),
						)
					}
					writeError(w, r, http.StatusInternalServerError, "internal_error", "internal server error")
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}

func CORS(allowedOrigins []string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if origin != "" && (slices.Contains(allowedOrigins, "*") || slices.Contains(allowedOrigins, origin)) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Request-ID, Idempotency-Key, X-Internal-Secret")
			}
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func RequireInternalSecret(secret string, next http.HandlerFunc) http.HandlerFunc {
	trimmed := strings.TrimSpace(secret)
	appEnv := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	isProd := appEnv == "production" || appEnv == "prod"
	return func(w http.ResponseWriter, r *http.Request) {
		if trimmed == "" {
			if isProd {
				writeError(w, r, http.StatusServiceUnavailable, "secret_not_configured", "internal service secret is not configured")
				return
			}
			next(w, r)
			return
		}
		provided := strings.TrimSpace(r.Header.Get("X-Internal-Secret"))
		if subtle.ConstantTimeCompare([]byte(provided), []byte(trimmed)) != 1 {
			writeError(w, r, http.StatusUnauthorized, "unauthorized", "missing or invalid internal service secret")
			return
		}
		next(w, r)
	}
}

type bucket struct {
	tokens     float64
	lastRefill time.Time
}

type RateLimiter struct {
	mu       sync.Mutex
	buckets  map[string]*bucket
	ratePerS float64
	burst    float64
}

func NewRateLimiter(perMinute int, burst int) *RateLimiter {
	if perMinute <= 0 {
		perMinute = 180
	}
	if burst <= 0 {
		burst = 45
	}
	return &RateLimiter{
		buckets:  make(map[string]*bucket),
		ratePerS: float64(perMinute) / 60.0,
		burst:    float64(burst),
	}
}

func (rl *RateLimiter) Allow(ip string) (bool, int) {
	now := time.Now()
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if len(rl.buckets) > 5000 {
		for k, b := range rl.buckets {
			if now.Sub(b.lastRefill) > 10*time.Minute {
				delete(rl.buckets, k)
			}
		}
	}

	b, exists := rl.buckets[ip]
	if !exists {
		b = &bucket{tokens: rl.burst - 1, lastRefill: now}
		rl.buckets[ip] = b
		return true, int(b.tokens)
	}

	elapsed := now.Sub(b.lastRefill).Seconds()
	b.tokens = min(rl.burst, b.tokens+elapsed*rl.ratePerS)
	b.lastRefill = now

	if b.tokens < 1 {
		return false, 0
	}
	b.tokens -= 1
	return true, int(b.tokens)
}

func RateLimit(rl *RateLimiter) func(http.Handler) http.Handler {
	return RateLimitWithInternalSecret(rl, "")
}

func RateLimitWithInternalSecret(rl *RateLimiter, internalSecret string) func(http.Handler) http.Handler {
	trimmedSecret := strings.TrimSpace(internalSecret)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/health" || r.URL.Path == "/healthz" || r.URL.Path == "/readyz" || r.URL.Path == "/metrics" {
				next.ServeHTTP(w, r)
				return
			}
			if trimmedSecret != "" {
				provided := strings.TrimSpace(r.Header.Get("X-Internal-Secret"))
				if len(provided) == len(trimmedSecret) && subtle.ConstantTimeCompare([]byte(provided), []byte(trimmedSecret)) == 1 {
					next.ServeHTTP(w, r)
					return
				}
			}
			allowed, remaining := rl.Allow(clientIP(r))
			w.Header().Set("X-RateLimit-Limit", strconv.Itoa(int(rl.burst)))
			w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(remaining))
			if !allowed {
				w.Header().Set("Retry-After", "5")
				writeError(w, r, http.StatusTooManyRequests, "rate_limited", "rate limit exceeded; retry shortly")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func clientIP(r *http.Request) string {
	if fwd := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); fwd != "" {
		if first, _, ok := strings.Cut(fwd, ","); ok {
			return strings.TrimSpace(first)
		}
		return fwd
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	return r.RemoteAddr
}

func MaxBodyBytes(limit int64) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			if r.Body != nil {
				r.Body = http.MaxBytesReader(w, r.Body, limit)
			}
			next.ServeHTTP(w, r)
		})
	}
}
