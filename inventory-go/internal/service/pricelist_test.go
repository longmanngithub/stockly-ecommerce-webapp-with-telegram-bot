package service_test

import (
	"testing"
	"time"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/service"
)

func TestEvaluatePrice_Odoo20PrecedenceAndMargins(t *testing.T) {
	now := time.Date(2026, 12, 3, 12, 0, 0, 0, time.UTC)
	prodID := int64(1)
	catID := int64(2)
	parentCatID := int64(1)

	product := domain.Product{
		ID:           prodID,
		SKU:          "SKU-1",
		CategoryID:   catID,
		CategoryPath: "1/2/",
		ListPrice:    100.00,
	}

	pricelist := domain.Pricelist{
		ID:       1,
		Name:     "Promo",
		Currency: "USD",
		Active:   true,
		Items: []domain.PricelistItem{
			{
				ID:            10,
				AppliedOn:     domain.AppliedOnGlobal,
				MinQuantity:   1,
				ComputePrice:  domain.ComputeDiscount,
				PriceDiscount: 5,
			},
			{
				ID:            11,
				AppliedOn:     domain.AppliedOnCategory,
				CategoryID:    &parentCatID,
				CategoryPath:  "1/",
				MinQuantity:   5,
				ComputePrice:  domain.ComputeDiscount,
				PriceDiscount: 15,
			},
			{
				ID:            12,
				AppliedOn:     domain.AppliedOnProduct,
				ProductID:     &prodID,
				MinQuantity:   10,
				ComputePrice:  domain.ComputeFixed,
				FixedPrice:    70.00,
			},
			{
				ID:             13,
				AppliedOn:      domain.AppliedOnVariant,
				ProductID:      &prodID,
				MinQuantity:    20,
				ComputePrice:   domain.ComputeDiscount,
				PriceDiscount:  50,
				PriceSurcharge: 5, // 50 + 5 = 55, clamped by max/min margin
				PriceMinMargin: -35,
			},
		},
	}

	tests := []struct {
		name      string
		qty       float64
		wantPrice float64
		wantRule  int64
	}{
		{"global fallback qty 1", 1, 95.00, 10},
		{"inherited category rule qty 5", 5, 85.00, 11},
		{"product fixed rule qty 10", 10, 70.00, 12},
		{"variant margin-clamped rule qty 20", 20, 65.00, 13},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := service.EvaluatePrice(product, pricelist, tc.qty, now)
			if got.UnitPrice != tc.wantPrice {
				t.Fatalf("UnitPrice = %.2f, want %.2f", got.UnitPrice, tc.wantPrice)
			}
			if got.MatchedRuleID == nil || *got.MatchedRuleID != tc.wantRule {
				t.Fatalf("MatchedRuleID = %v, want %d", got.MatchedRuleID, tc.wantRule)
			}
		})
	}
}
