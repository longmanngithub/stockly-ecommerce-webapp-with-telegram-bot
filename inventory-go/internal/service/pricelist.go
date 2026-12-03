package service

import (
	"math"
	"sort"
	"strings"
	"time"

	"stockly/inventory-go/internal/domain"
)

// EvaluatePrice resolves the highest-precedence applicable pricelist rule
// and computes the final unit price with rounding and margin bounds.
func EvaluatePrice(product domain.Product, pricelist domain.Pricelist, qty float64, now time.Time) domain.PriceEvaluation {
	if qty <= 0 {
		qty = 1
	}
	baseListPrice := product.ListPrice
	if baseListPrice <= 0 {
		baseListPrice = product.Price
	}

	// Sort rules by specificity: applied_on ASC, min_quantity DESC, category_id DESC, id DESC
	items := make([]domain.PricelistItem, len(pricelist.Items))
	copy(items, pricelist.Items)
	sort.SliceStable(items, func(i, j int) bool {
		a, b := items[i], items[j]
		if a.AppliedOn != b.AppliedOn {
			return a.AppliedOn < b.AppliedOn
		}
		if a.MinQuantity != b.MinQuantity {
			return a.MinQuantity > b.MinQuantity
		}
		catA, catB := int64(0), int64(0)
		if a.CategoryID != nil {
			catA = *a.CategoryID
		}
		if b.CategoryID != nil {
			catB = *b.CategoryID
		}
		if catA != catB {
			return catA > catB
		}
		return a.ID > b.ID
	})

	for _, rule := range items {
		if !isRuleApplicable(rule, product, qty, now) {
			continue
		}
		computed := computeRulePrice(rule, baseListPrice)
		ruleID := rule.ID
		discountPct := 0.0
		if baseListPrice > 0 && computed < baseListPrice {
			discountPct = math.Round(((baseListPrice-computed)/baseListPrice)*10000) / 100
		}
		return domain.PriceEvaluation{
			SKU:           product.SKU,
			Quantity:      qty,
			PricelistID:   pricelist.ID,
			PricelistName: pricelist.Name,
			BasePrice:     roundCents(baseListPrice),
			UnitPrice:     roundCents(computed),
			DiscountPct:   discountPct,
			MatchedRuleID: &ruleID,
			AppliedOn:     string(rule.AppliedOn),
		}
	}

	return domain.PriceEvaluation{
		SKU:           product.SKU,
		Quantity:      qty,
		PricelistID:   pricelist.ID,
		PricelistName: pricelist.Name,
		BasePrice:     roundCents(baseListPrice),
		UnitPrice:     roundCents(baseListPrice),
		DiscountPct:   0,
	}
}

func isRuleApplicable(rule domain.PricelistItem, product domain.Product, qty float64, now time.Time) bool {
	if qty < rule.MinQuantity {
		return false
	}
	if rule.DateStart != nil && now.Before(*rule.DateStart) {
		return false
	}
	if rule.DateEnd != nil && now.After(*rule.DateEnd) {
		return false
	}

	switch rule.AppliedOn {
	case domain.AppliedOnVariant, domain.AppliedOnProduct:
		return rule.ProductID != nil && *rule.ProductID == product.ID
	case domain.AppliedOnCategory:
		if rule.CategoryID == nil {
			return false
		}
		if product.CategoryID == *rule.CategoryID {
			return true
		}
		if rule.CategoryPath != "" && product.CategoryPath != "" {
			return strings.HasPrefix(product.CategoryPath, rule.CategoryPath)
		}
		return false
	case domain.AppliedOnGlobal:
		return true
	default:
		return false
	}
}

func computeRulePrice(rule domain.PricelistItem, basePrice float64) float64 {
	if rule.ComputePrice == domain.ComputeFixed {
		if rule.FixedPrice < 0 {
			return 0
		}
		return rule.FixedPrice
	}

	discount := rule.PriceDiscount
	if rule.ComputePrice == domain.ComputeMarkup {
		// Markup mode applies a negative discount percentage.
		discount = -math.Abs(rule.PriceDiscount)
	}

	price := basePrice - (basePrice * (discount / 100.0))
	if rule.PriceRound > 0 {
		price = math.Round(price/rule.PriceRound) * rule.PriceRound
	}
	price += rule.PriceSurcharge

	if rule.PriceMinMargin != 0 {
		minPrice := basePrice + rule.PriceMinMargin
		if price < minPrice {
			price = minPrice
		}
	}
	if rule.PriceMaxMargin != 0 {
		maxPrice := basePrice + rule.PriceMaxMargin
		if price > maxPrice {
			price = maxPrice
		}
	}
	if price < 0 {
		return 0
	}
	return price
}

func roundCents(v float64) float64 {
	return math.Round(v*100) / 100
}
