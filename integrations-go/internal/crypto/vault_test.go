package crypto

import "testing"

func TestVaultRoundTripAndAAD(t *testing.T) {
	v, err := NewVault("0123456789abcdef0123456789abcdef", true)
	if err != nil {
		t.Fatalf("expected valid vault, got %v", err)
	}

	orig := map[string]string{
		"secret_key":     "sk_test_51ABC123DEF456",
		"webhook_secret": "whsec_987654321",
	}
	ct, nonce, err := v.EncryptSecrets("stripe", orig)
	if err != nil {
		t.Fatalf("encrypt failed: %v", err)
	}

	dec, err := v.DecryptSecrets("stripe", ct, nonce)
	if err != nil {
		t.Fatalf("decrypt failed: %v", err)
	}
	if dec["secret_key"] != orig["secret_key"] || dec["webhook_secret"] != orig["webhook_secret"] {
		t.Fatalf("roundtrip mismatch: got %+v", dec)
	}

	// Wrong provider AAD must fail authentication tag verification
	if _, err := v.DecryptSecrets("cutluy", ct, nonce); err == nil {
		t.Fatalf("expected AAD mismatch error when decrypting under another provider")
	}
}

func TestVaultRequiresLongMasterKeyInProduction(t *testing.T) {
	if _, err := NewVault("short", true); err == nil {
		t.Fatalf("expected error for short production key")
	}
}

func TestMaskSecret(t *testing.T) {
	if got := MaskSecret(""); got != "" {
		t.Fatalf("expected empty, got %q", got)
	}
	if got := MaskSecret("abc123"); got != "••••••••" {
		t.Fatalf("expected full mask for short secret, got %q", got)
	}
	if got := MaskSecret("sk_test_5123456789xyz"); got != "sk_t••••••••••••9xyz" {
		t.Fatalf("unexpected mask: %q", got)
	}
}
