package repository

import "stockly/inventory-go/internal/domain"

type SeedData struct {
	Categories []domain.Category
	Products   []domain.Product
	Quantities map[string]float64
	Orderpoints []struct {
		SKU string
		Min float64
		Max float64
	}
}

// DefaultSeed returns a curated retail apparel & accessories catalog matching the Retail Inventory UI.
func DefaultSeed() SeedData {
	return SeedData{
		Categories: []domain.Category{
			{ID: 1, Name: "All", ParentPath: "1/", CompleteName: "All"},
			{ID: 2, Name: "T-shirts", ParentPath: "1/2/", CompleteName: "All / T-shirts"},
			{ID: 3, Name: "Hoodies", ParentPath: "1/3/", CompleteName: "All / Hoodies"},
			{ID: 4, Name: "Jeans", ParentPath: "1/4/", CompleteName: "All / Jeans"},
			{ID: 5, Name: "Jackets", ParentPath: "1/5/", CompleteName: "All / Jackets"},
		},
		Products: []domain.Product{
			{
				ID: 1, SKU: "SKU-1", Barcode: "890100000101", Name: "Jacquemus Largo",
				Description: "Tailored heavyweight cotton shirt with minimalist pocket hardware.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 108.30, OldPrice: 114.00, StandardPrice: 52.00, SaleDiscountPct: 5,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "tshirt-jacquemus",
			},
			{
				ID: 2, SKU: "SKU-2", Barcode: "890100000102", Name: "Aries x Umbro Centenary",
				Description: "Limited capsule technical jersey in breathable mesh knit.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 129.60, OldPrice: 140.90, StandardPrice: 64.00, SaleDiscountPct: 8,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "tshirt-aries",
			},
			{
				ID: 3, SKU: "SKU-3", Barcode: "890100000103", Name: "There Was One",
				Description: "Straight-cut Japanese selvedge denim trousers.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 4,
				ListPrice: 264.35, OldPrice: 311.00, StandardPrice: 125.00, SaleDiscountPct: 15,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "jeans-two",
			},
			{
				ID: 4, SKU: "SKU-4", Barcode: "890100000104", Name: "Sleeved Cardigan",
				Description: "Ribbed merino wool technical cardigan with concealed zip.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 52.25, OldPrice: 55.00, StandardPrice: 24.00, SaleDiscountPct: 5,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "hoodie-cardigan",
			},
			{
				ID: 5, SKU: "SKU-5", Barcode: "890100000105", Name: "Nothing Tech Shell",
				Description: "Matte nylon wind-resistant field jacket with modular pockets.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 210.00, OldPrice: 240.00, StandardPrice: 98.00, SaleDiscountPct: 12,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "jacket-shell",
			},
			{
				ID: 6, SKU: "SKU-6", Barcode: "890100000106", Name: "Monolith Heavy Hoodie",
				Description: "520gsm French terry boxy hoodie in obsidian wash.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 145.00, OldPrice: 160.00, StandardPrice: 66.00, SaleDiscountPct: 9,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "hoodie-monolith",
			},
			{
				ID: 7, SKU: "SKU-7", Barcode: "890100000107", Name: "Studio Cargo Denim",
				Description: "Relaxed utility cargo jeans with articulated knee pleats.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 4,
				ListPrice: 198.00, OldPrice: 220.00, StandardPrice: 89.00, SaleDiscountPct: 10,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "jeans-cargo",
			},
			{
				ID: 8, SKU: "SKU-8", Barcode: "890100000108", Name: "Atelier Puffer Vest",
				Description: "Recycled down insulated vest in matte stone finish.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 175.00, OldPrice: 195.00, StandardPrice: 82.00, SaleDiscountPct: 10,
				UoMName: "Units", Active: true, SaleOK: true, ImageTag: "jacket-vest",
			},
		},
		Quantities: map[string]float64{
			"SKU-1": 118,
			"SKU-2": 328,
			"SKU-3": 118,
			"SKU-4": 26, // Low-stock demo item near threshold
			"SKU-5": 42,
			"SKU-6": 95,
			"SKU-7": 64,
			"SKU-8": 14, // Low-stock alert active by default (14 < min 20)
		},
		Orderpoints: []struct {
			SKU string
			Min float64
			Max float64
		}{
			{SKU: "SKU-1", Min: 30, Max: 150},
			{SKU: "SKU-2", Min: 40, Max: 350},
			{SKU: "SKU-3", Min: 25, Max: 140},
			{SKU: "SKU-4", Min: 30, Max: 100},
			{SKU: "SKU-5", Min: 15, Max: 80},
			{SKU: "SKU-6", Min: 25, Max: 120},
			{SKU: "SKU-7", Min: 20, Max: 90},
			{SKU: "SKU-8", Min: 20, Max: 80},
		},
	}
}

func DefaultSuppliers() []domain.Supplier {
	return []domain.Supplier{
		{ID: 1, Name: "Atelier Textile Mill", Code: "SUP-ATM", Email: "orders@ateliermill.eu", Phone: "+33 1 42 68 55 00", CountryCode: "FR", City: "Paris", LeadTimeDay: 4, Active: true, Notes: "Primary European knitwear & jersey supplier"},
		{ID: 2, Name: "Kyoto Loom Co.", Code: "SUP-KLC", Email: "supply@kyotoloom.jp", Phone: "+81 75 555 0192", CountryCode: "JP", City: "Kyoto", LeadTimeDay: 7, Active: true, Notes: "Japanese selvedge denim and canvas weave"},
		{ID: 3, Name: "Nordic Technical Fabrics", Code: "SUP-NTF", Email: "dispatch@nordictech.se", Phone: "+46 8 501 24 00", CountryCode: "SE", City: "Stockholm", LeadTimeDay: 5, Active: true, Notes: "Outerwear shells & recycled down fill"},
	}
}

func DefaultProductSuppliers() []domain.ProductSupplierInfo {
	return []domain.ProductSupplierInfo{
		{ID: 1, ProductID: 1, SKU: "SKU-1", SupplierID: 1, SupplierName: "Atelier Textile Mill", VendorCode: "ATM-LARGO", MinQty: 10, Price: 50.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 2, ProductID: 2, SKU: "SKU-2", SupplierID: 1, SupplierName: "Atelier Textile Mill", VendorCode: "ATM-ARIES", MinQty: 10, Price: 62.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 3, ProductID: 3, SKU: "SKU-3", SupplierID: 2, SupplierName: "Kyoto Loom Co.", VendorCode: "KLC-SELV03", MinQty: 5, Price: 120.00, Currency: "USD", DelayDays: 7, Sequence: 1},
		{ID: 4, ProductID: 4, SKU: "SKU-4", SupplierID: 1, SupplierName: "Atelier Textile Mill", VendorCode: "ATM-CARD04", MinQty: 10, Price: 23.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 5, ProductID: 5, SKU: "SKU-5", SupplierID: 3, SupplierName: "Nordic Technical Fabrics", VendorCode: "NTF-SHL05", MinQty: 5, Price: 94.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 6, ProductID: 6, SKU: "SKU-6", SupplierID: 1, SupplierName: "Atelier Textile Mill", VendorCode: "ATM-HOOD06", MinQty: 10, Price: 64.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 7, ProductID: 7, SKU: "SKU-7", SupplierID: 2, SupplierName: "Kyoto Loom Co.", VendorCode: "KLC-CARGO07", MinQty: 5, Price: 86.00, Currency: "USD", DelayDays: 7, Sequence: 1},
		{ID: 8, ProductID: 8, SKU: "SKU-8", SupplierID: 3, SupplierName: "Nordic Technical Fabrics", VendorCode: "NTF-VEST08", MinQty: 5, Price: 78.00, Currency: "USD", DelayDays: 5, Sequence: 1},
	}
}
