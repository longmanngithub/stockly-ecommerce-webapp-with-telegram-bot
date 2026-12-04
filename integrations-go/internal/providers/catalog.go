package providers

import (
	"fmt"
	"os"
	"strings"
)

type FieldSpec struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	EnvKey      string `json:"env_key"`
	Placeholder string `json:"placeholder"`
	DefaultVal  string `json:"default_value,omitempty"`
	Required    bool   `json:"required"`
	Secret      bool   `json:"is_secret"`
	Type        string `json:"input_type"` // text | password | number | url | email | select
	Options     []string `json:"options,omitempty"`
	HelpText    string `json:"help_text,omitempty"`
}

type ProviderSpec struct {
	Key         string      `json:"provider"`
	Name        string      `json:"name"`
	Category    string      `json:"category"`
	Description string      `json:"description"`
	PublicFields []FieldSpec `json:"public_fields"`
	SecretFields []FieldSpec `json:"secret_fields"`
}

var Catalog = []ProviderSpec{
	{
		Key:         "stripe",
		Name:        "Stripe Sandbox",
		Category:    "PAYMENTS",
		Description: "In-app card & wallet checkout powered by PaymentIntents (sandbox test mode enforced).",
		PublicFields: []FieldSpec{
			{
				Key:         "publishable_key",
				Label:       "Publishable Key (pk_test_...)",
				EnvKey:      "STRIPE_PUBLISHABLE_KEY",
				Placeholder: "pk_test_51...",
				Required:    true,
				Type:        "text",
				HelpText:    "Used safely in the storefront Payment Element inside /shop and Telegram Mini App.",
			},
			{
				Key:        "sandbox_only",
				Label:      "Sandbox Mode",
				EnvKey:     "STRIPE_SANDBOX_ONLY",
				DefaultVal: "true",
				Type:       "select",
				Options:    []string{"true"},
				HelpText:   "Live pk_live_ / sk_live_ keys are blocked while demo sandbox mode is enforced.",
			},
		},
		SecretFields: []FieldSpec{
			{
				Key:         "secret_key",
				Label:       "Secret Key (sk_test_...)",
				EnvKey:      "STRIPE_SECRET_KEY",
				Placeholder: "sk_test_51...",
				Required:    true,
				Secret:      true,
				Type:        "password",
			},
			{
				Key:         "webhook_secret",
				Label:       "Webhook Signing Secret",
				EnvKey:      "STRIPE_WEBHOOK_SECRET",
				Placeholder: "whsec_...",
				Required:    false,
				Secret:      true,
				Type:        "password",
			},
		},
	},
	{
		Key:         "cutluy",
		Name:        "CutLuy KHQR",
		Category:    "PAYMENTS",
		Description: "Cambodia USD KHQR payment rail with raw-body HMAC-SHA256 webhook verification.",
		PublicFields: []FieldSpec{
			{
				Key:         "base_url",
				Label:       "API Base URL",
				EnvKey:      "CUTLUY_BASE_URL",
				Placeholder: "https://cutluy.com",
				DefaultVal:  "https://cutluy.com",
				Required:    true,
				Type:        "url",
			},
		},
		SecretFields: []FieldSpec{
			{
				Key:         "api_key",
				Label:       "CutLuy API Key",
				EnvKey:      "CUTLUY_API_KEY",
				Placeholder: "ck_live_...",
				Required:    true,
				Secret:      true,
				Type:        "password",
			},
			{
				Key:         "webhook_secret",
				Label:       "Webhook Endpoint Secret",
				EnvKey:      "CUTLUY_WEBHOOK_SECRET",
				Placeholder: "whsec_...",
				Required:    false,
				Secret:      true,
				Type:        "password",
			},
		},
	},
	{
		Key:         "telegram",
		Name:        "Telegram Bot & Mini App",
		Category:    "CHANNELS",
		Description: "Deep-link OTP authentication, RBAC-scoped operations commands, and checkout alerts.",
		PublicFields: []FieldSpec{
			{
				Key:         "bot_username",
				Label:       "Bot Username",
				EnvKey:      "TELEGRAM_BOT_USERNAME",
				Placeholder: "stockly_enterprise_bot",
				Required:    true,
				Type:        "text",
			},
			{
				Key:         "admin_chat_ids",
				Label:       "Admin Alert Chat IDs",
				EnvKey:      "TELEGRAM_ADMIN_CHAT_IDS",
				Placeholder: "123456789,987654321",
				Required:    false,
				Type:        "text",
				HelpText:    "Comma-separated Telegram numeric chat IDs receiving low-stock & ops alerts.",
			},
		},
		SecretFields: []FieldSpec{
			{
				Key:         "bot_token",
				Label:       "BotFather Token",
				EnvKey:      "TELEGRAM_BOT_TOKEN",
				Placeholder: "123456:ABC-DEF...",
				Required:    true,
				Secret:      true,
				Type:        "password",
			},
			{
				Key:         "webhook_secret",
				Label:       "Webhook Secret Token",
				EnvKey:      "TELEGRAM_WEBHOOK_SECRET",
				Placeholder: "stockly_tg_webhook_secret",
				Required:    false,
				Secret:      true,
				Type:        "password",
			},
		},
	},
	{
		Key:         "gmail_smtp",
		Name:        "Gmail SMTP",
		Category:    "MESSAGING",
		Description: "Outbound email delivery for staff invitations, order receipts, and password recovery.",
		PublicFields: []FieldSpec{
			{
				Key:         "host",
				Label:       "SMTP Host",
				EnvKey:      "MAIL_HOST",
				Placeholder: "smtp.gmail.com",
				DefaultVal:  "smtp.gmail.com",
				Required:    true,
				Type:        "text",
			},
			{
				Key:         "port",
				Label:       "SMTP Port",
				EnvKey:      "MAIL_PORT",
				Placeholder: "587",
				DefaultVal:  "587",
				Required:    true,
				Type:        "number",
			},
			{
				Key:        "encryption",
				Label:      "Transport Encryption",
				EnvKey:     "MAIL_SCHEME",
				DefaultVal: "tls",
				Type:       "select",
				Options:    []string{"tls", "ssl"},
			},
			{
				Key:         "username",
				Label:       "Gmail Account Email",
				EnvKey:      "MAIL_USERNAME",
				Placeholder: "notifications@gmail.com",
				Required:    true,
				Type:        "email",
			},
			{
				Key:         "from_address",
				Label:       "From Address",
				EnvKey:      "MAIL_FROM_ADDRESS",
				Placeholder: "noreply@stockly.io",
				Required:    false,
				Type:        "email",
			},
			{
				Key:         "from_name",
				Label:       "From Display Name",
				EnvKey:      "MAIL_FROM_NAME",
				Placeholder: "Stockly",
				DefaultVal:  "Stockly",
				Required:    false,
				Type:        "text",
			},
		},
		SecretFields: []FieldSpec{
			{
				Key:         "password",
				Label:       "Google App Password",
				EnvKey:      "MAIL_PASSWORD",
				Placeholder: "16-character App Password",
				Required:    true,
				Secret:      true,
				Type:        "password",
			},
		},
	},
	{
		Key:         "s3_storage",
		Name:        "S3 / Cloudflare R2",
		Category:    "STORAGE",
		Description: "Product photography, staff avatars, and uploaded media object storage.",
		PublicFields: []FieldSpec{
			{
				Key:         "endpoint",
				Label:       "Endpoint URL",
				EnvKey:      "S3_ENDPOINT",
				Placeholder: "https://<account>.r2.cloudflarestorage.com",
				Required:    true,
				Type:        "url",
			},
			{
				Key:         "bucket",
				Label:       "Bucket Name",
				EnvKey:      "S3_BUCKET",
				Placeholder: "stockly-media",
				Required:    true,
				Type:        "text",
			},
			{
				Key:         "region",
				Label:       "Region",
				EnvKey:      "S3_REGION",
				Placeholder: "us-east-1",
				DefaultVal:  "us-east-1",
				Required:    false,
				Type:        "text",
			},
		},
		SecretFields: []FieldSpec{
			{
				Key:         "access_key_id",
				Label:       "Access Key ID",
				EnvKey:      "S3_ACCESS_KEY_ID",
				Placeholder: "access key id...",
				Required:    true,
				Secret:      true,
				Type:        "password",
			},
			{
				Key:         "secret_access_key",
				Label:       "Secret Access Key",
				EnvKey:      "S3_SECRET_ACCESS_KEY",
				Placeholder: "secret access key...",
				Required:    true,
				Secret:      true,
				Type:        "password",
			},
		},
	},
}

func FindSpec(key string) (ProviderSpec, bool) {
	for _, spec := range Catalog {
		if spec.Key == key {
			return spec, true
		}
	}
	return ProviderSpec{}, false
}

// EnvFallback returns merged public and secret values currently populated in container env vars.
func EnvFallback(spec ProviderSpec) (pub map[string]string, sec map[string]string) {
	pub = make(map[string]string, len(spec.PublicFields))
	sec = make(map[string]string, len(spec.SecretFields))

	for _, f := range spec.PublicFields {
		v := strings.TrimSpace(os.Getenv(f.EnvKey))
		if v == "" && spec.Key == "stripe" && f.Key == "publishable_key" {
			v = strings.TrimSpace(os.Getenv("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"))
		}
		if v == "" && spec.Key == "telegram" && f.Key == "bot_username" {
			v = strings.TrimSpace(os.Getenv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME"))
		}
		if v == "" {
			v = f.DefaultVal
		}
		if v != "" {
			pub[f.Key] = v
		}
	}

	for _, f := range spec.SecretFields {
		v := strings.TrimSpace(os.Getenv(f.EnvKey))
		if v != "" {
			sec[f.Key] = v
		}
	}
	return pub, sec
}

// ValidateConfig checks provider-specific guardrails (e.g., Stripe sandbox key prefixes).
func ValidateConfig(provider string, pub map[string]string, sec map[string]string) error {
	if provider == "stripe" {
		if pk := strings.TrimSpace(pub["publishable_key"]); pk != "" && !strings.HasPrefix(pk, "pk_test_") {
			return fmt.Errorf("Stripe publishable key must start with pk_test_ (sandbox mode only)")
		}
		if sk := strings.TrimSpace(sec["secret_key"]); sk != "" && !strings.HasPrefix(sk, "sk_test_") {
			return fmt.Errorf("Stripe secret key must start with sk_test_ (sandbox mode only)")
		}
		pub["sandbox_only"] = "true"
	}
	if provider == "cutluy" {
		if base := strings.TrimSpace(pub["base_url"]); base != "" {
			if !strings.HasPrefix(base, "https://") && !strings.HasPrefix(base, "http://") {
				return fmt.Errorf("CutLuy base_url must start with https:// or http://")
			}
		}
	}
	if provider == "gmail_smtp" {
		if port := strings.TrimSpace(pub["port"]); port != "" {
			for _, r := range port {
				if r < '0' || r > '9' {
					return fmt.Errorf("SMTP port must be numeric")
				}
			}
		}
	}
	return nil
}
