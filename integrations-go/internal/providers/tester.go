package providers

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"strings"
	"time"
)

type TestResult struct {
	OK        bool           `json:"ok"`
	Message   string         `json:"message"`
	LatencyMs int64          `json:"latency_ms"`
	Details   map[string]any `json:"details,omitempty"`
}

func TestConnection(ctx context.Context, provider string, pub map[string]string, sec map[string]string) TestResult {
	start := time.Now()
	client := &http.Client{Timeout: 7 * time.Second}

	switch provider {
	case "stripe":
		sk := strings.TrimSpace(sec["secret_key"])
		if sk == "" {
			return failRes(start, "STRIPE_SECRET_KEY is not configured.")
		}
		if !strings.HasPrefix(sk, "sk_test_") {
			return failRes(start, "Rejected: only Stripe sandbox keys (sk_test_*) are permitted.")
		}
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.stripe.com/v1/balance", nil)
		req.SetBasicAuth(sk, "")
		resp, err := client.Do(req)
		if err != nil {
			return failRes(start, "Stripe API unreachable: "+err.Error())
		}
		defer resp.Body.Close()
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			return okRes(start, "Stripe Sandbox API authenticated (/v1/balance reachable).", map[string]any{"http_status": resp.StatusCode})
		}
		return failRes(start, fmt.Sprintf("Stripe rejected credentials (HTTP %d).", resp.StatusCode))

	case "cutluy":
		key := strings.TrimSpace(sec["api_key"])
		base := strings.TrimRight(strings.TrimSpace(pub["base_url"]), "/")
		if base == "" {
			base = "https://cutluy.com"
		}
		if key == "" {
			return failRes(start, "CUTLUY_API_KEY is not configured.")
		}
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, base+"/v1/usage", nil)
		req.Header.Set("Authorization", "Bearer "+key)
		req.Header.Set("Accept", "application/json")
		resp, err := client.Do(req)
		if err != nil {
			return failRes(start, "CutLuy API unreachable: "+err.Error())
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			var parsed map[string]any
			_ = json.Unmarshal(body, &parsed)
			return okRes(start, "CutLuy KHQR API connected (/v1/usage verified).", parsed)
		}
		return failRes(start, fmt.Sprintf("CutLuy returned HTTP %d.", resp.StatusCode))

	case "telegram":
		tok := strings.TrimSpace(sec["bot_token"])
		if tok == "" {
			return failRes(start, "TELEGRAM_BOT_TOKEN is not configured.")
		}
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.telegram.org/bot"+tok+"/getMe", nil)
		resp, err := client.Do(req)
		if err != nil {
			return failRes(start, "Telegram Bot API unreachable: "+err.Error())
		}
		defer resp.Body.Close()
		var parsed struct {
			OK          bool `json:"ok"`
			Description string `json:"description"`
			Result      struct {
				Username string `json:"username"`
				ID       int64  `json:"id"`
			} `json:"result"`
		}
		_ = json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&parsed)
		if resp.StatusCode == 200 && parsed.OK {
			webhookSecret := strings.TrimSpace(sec["webhook_secret"])
			if webhookSecret == "" {
				webhookSecret = strings.TrimSpace(os.Getenv("TELEGRAM_WEBHOOK_SECRET"))
			}
			webhookInfo := SyncTelegramWebhook(ctx, tok, webhookSecret)
			return okRes(start, fmt.Sprintf("Connected to @%s (id=%d).%s", parsed.Result.Username, parsed.Result.ID, webhookInfo), map[string]any{
				"bot_username": parsed.Result.Username,
				"bot_id":       parsed.Result.ID,
			})
		}
		msg := parsed.Description
		if msg == "" {
			msg = fmt.Sprintf("Telegram rejected token (HTTP %d).", resp.StatusCode)
		}
		return failRes(start, msg)

	case "gmail_smtp":
		host := strings.TrimSpace(pub["host"])
		if host == "" {
			host = "smtp.gmail.com"
		}
		port := strings.TrimSpace(pub["port"])
		if port == "" {
			port = "587"
		}
		user := strings.TrimSpace(pub["username"])
		pass := strings.TrimSpace(sec["password"])
		enc := strings.ToLower(strings.TrimSpace(pub["encryption"]))
		if user == "" || pass == "" {
			return failRes(start, "SMTP username and password are required.")
		}
		addr := net.JoinHostPort(host, port)
		dialer := &net.Dialer{Timeout: 6 * time.Second}
		var conn net.Conn
		var err error
		if enc == "ssl" || port == "465" {
			conn, err = tls.DialWithDialer(dialer, "tcp", addr, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		} else {
			conn, err = dialer.DialContext(ctx, "tcp", addr)
		}
		if err != nil {
			return failRes(start, "SMTP connection failed: "+err.Error())
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(7 * time.Second))
		c, err := smtp.NewClient(conn, host)
		if err != nil {
			return failRes(start, "SMTP handshake error: "+err.Error())
		}
		defer c.Close()
		if enc != "ssl" && port != "465" {
			if ok, _ := c.Extension("STARTTLS"); ok {
				if err := c.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
					return failRes(start, "SMTP STARTTLS failed: "+err.Error())
				}
			}
		}
		auth := smtp.PlainAuth("", user, pass, host)
		if err := c.Auth(auth); err != nil {
			return failRes(start, "SMTP authentication failed: "+err.Error())
		}
		_ = c.Quit()
		return okRes(start, fmt.Sprintf("Authenticated to %s:%s as %s.", host, port, user), nil)

	case "s3_storage":
		endpoint := strings.TrimRight(strings.TrimSpace(pub["endpoint"]), "/")
		bucket := strings.TrimSpace(pub["bucket"])
		ak := strings.TrimSpace(sec["access_key_id"])
		sk := strings.TrimSpace(sec["secret_access_key"])
		if endpoint == "" || bucket == "" || ak == "" || sk == "" {
			return failRes(start, "Endpoint, bucket, access key ID, and secret key are required.")
		}
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+"/", nil)
		resp, err := client.Do(req)
		if err != nil {
			return failRes(start, "Object storage endpoint unreachable: "+err.Error())
		}
		defer resp.Body.Close()
		return okRes(start, fmt.Sprintf("Storage endpoint %s reachable for bucket %s (HTTP %d).", endpoint, bucket, resp.StatusCode), map[string]any{
			"http_status": resp.StatusCode,
			"bucket":      bucket,
		})
	}

	return failRes(start, "Unknown integration provider.")
}

func resolvePublicFrontendURL() string {
	candidates := []string{
		strings.TrimSpace(os.Getenv("FRONTEND_URL")),
		strings.TrimSpace(os.Getenv("NEXT_PUBLIC_SITE_URL")),
	}
	if prodHost := strings.TrimSpace(os.Getenv("VERCEL_PROJECT_PRODUCTION_URL")); prodHost != "" {
		candidates = append(candidates, "https://"+strings.TrimPrefix(strings.TrimPrefix(prodHost, "https://"), "http://"))
	}
	for _, c := range candidates {
		u := strings.TrimRight(c, "/")
		if strings.HasPrefix(u, "https://") && !strings.Contains(u, "ngrok") {
			return u
		}
	}
	for _, c := range candidates {
		u := strings.TrimRight(c, "/")
		if strings.HasPrefix(u, "https://") {
			return u
		}
	}
	return ""
}

// SyncTelegramWebhook registers the Telegram Bot webhook & Open Shop Web App menu button against the public HTTPS storefront URL.
func SyncTelegramWebhook(ctx context.Context, botToken string, webhookSecret string) string {
	tok := strings.TrimSpace(botToken)
	if tok == "" {
		return ""
	}
	frontendURL := resolvePublicFrontendURL()
	if frontendURL == "" {
		return ""
	}
	sec := strings.TrimSpace(webhookSecret)
	if sec == "" {
		sec = strings.TrimSpace(os.Getenv("TELEGRAM_WEBHOOK_SECRET"))
	}
	if sec == "" {
		return ""
	}

	client := &http.Client{Timeout: 6 * time.Second}
	note := ""
	whBody, _ := json.Marshal(map[string]any{
		"url":             frontendURL + "/api/telegram/webhook",
		"secret_token":    sec,
		"allowed_updates": []string{"message", "callback_query"},
	})
	whReq, _ := http.NewRequestWithContext(ctx, http.MethodPost, fmt.Sprintf("https://api.telegram.org/bot%s/setWebhook", tok), bytes.NewReader(whBody))
	whReq.Header.Set("Content-Type", "application/json")
	if whResp, whErr := client.Do(whReq); whErr == nil {
		_ = whResp.Body.Close()
		if whResp.StatusCode == 200 {
			note = " Webhook synced to " + frontendURL + "/api/telegram/webhook."
		}
	}

	menuBody, _ := json.Marshal(map[string]any{
		"menu_button": map[string]any{
			"type":    "web_app",
			"text":    "Open Shop",
			"web_app": map[string]any{"url": frontendURL + "/"},
		},
	})
	menuReq, _ := http.NewRequestWithContext(ctx, http.MethodPost, fmt.Sprintf("https://api.telegram.org/bot%s/setChatMenuButton", tok), bytes.NewReader(menuBody))
	menuReq.Header.Set("Content-Type", "application/json")
	if menuResp, menuErr := client.Do(menuReq); menuErr == nil {
		_ = menuResp.Body.Close()
		if menuResp.StatusCode == 200 {
			note += " Menu button updated to " + frontendURL + "/."
		}
	}
	return note
}

func okRes(start time.Time, msg string, details map[string]any) TestResult {
	return TestResult{
		OK:        true,
		Message:   msg,
		LatencyMs: max(1, time.Since(start).Milliseconds()),
		Details:   details,
	}
}

func failRes(start time.Time, msg string) TestResult {
	return TestResult{
		OK:        false,
		Message:   msg,
		LatencyMs: max(1, time.Since(start).Milliseconds()),
	}
}
