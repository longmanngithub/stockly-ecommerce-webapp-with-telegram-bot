package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
)

const aadPrefix = "stockly:integrations:v1:"

// Vault provides AES-256-GCM envelope encryption for provider credentials.
type Vault struct {
	key []byte
}

// NewVault derives a 256-bit key using SHA-256 over the configured master key.
// In production mode, masterKey is required and must be at least 32 characters.
func NewVault(masterKey string, isProduction bool) (*Vault, error) {
	trimmed := strings.TrimSpace(masterKey)
	if isProduction && len(trimmed) < 32 {
		return nil, errors.New("INTEGRATIONS_MASTER_KEY must be at least 32 characters in production")
	}
	if trimmed == "" {
		trimmed = "stockly_dev_integrations_master_key_2026_do_not_use_in_prod"
	}
	sum := sha256.Sum256([]byte(trimmed))
	return &Vault{key: sum[:]}, nil
}

// EncryptSecrets serializes and encrypts a secret map for a specific provider using AES-256-GCM.
func (v *Vault) EncryptSecrets(provider string, secrets map[string]string) (ciphertext []byte, nonce []byte, err error) {
	clean := make(map[string]string, len(secrets))
	for k, val := range secrets {
		if strings.TrimSpace(val) != "" {
			clean[k] = val
		}
	}
	if len(clean) == 0 {
		return nil, nil, nil
	}
	plaintext, err := json.Marshal(clean)
	if err != nil {
		return nil, nil, err
	}

	block, err := aes.NewCipher(v.key)
	if err != nil {
		return nil, nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, nil, err
	}

	nonce = make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, nil, err
	}

	aad := []byte(aadPrefix + provider)
	sealed := gcm.Seal(nil, nonce, plaintext, aad)
	return sealed, nonce, nil
}

// DecryptSecrets decrypts AES-256-GCM ciphertext authenticated with the provider AAD.
func (v *Vault) DecryptSecrets(provider string, ciphertext []byte, nonce []byte) (map[string]string, error) {
	if len(ciphertext) == 0 {
		return map[string]string{}, nil
	}
	block, err := aes.NewCipher(v.key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(nonce) != gcm.NonceSize() {
		return nil, fmt.Errorf("invalid nonce length: %d", len(nonce))
	}

	aad := []byte(aadPrefix + provider)
	plaintext, err := gcm.Open(nil, nonce, ciphertext, aad)
	if err != nil {
		return nil, err
	}
	var out map[string]string
	if err := json.Unmarshal(plaintext, &out); err != nil {
		return nil, err
	}
	if out == nil {
		out = map[string]string{}
	}
	return out, nil
}

// MaskSecret redacts a secret value, preserving only a tiny non-reversible hint for longer tokens.
func MaskSecret(val string) string {
	trimmed := strings.TrimSpace(val)
	if trimmed == "" {
		return ""
	}
	runes := []rune(trimmed)
	if len(runes) <= 8 {
		return "••••••••"
	}
	return string(runes[:4]) + "••••••••••••" + string(runes[len(runes)-4:])
}
