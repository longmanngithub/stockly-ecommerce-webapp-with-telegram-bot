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

// DefaultSeed returns the official 2026 Nothing & CMF hardware and accessories catalog.
func DefaultSeed() SeedData {
	return SeedData{
		Categories: []domain.Category{
			{ID: 1, Name: "All", ParentPath: "1/", CompleteName: "All"},
			{ID: 2, Name: "Phones", ParentPath: "1/2/", CompleteName: "All / Phones"},
			{ID: 3, Name: "Audio", ParentPath: "1/3/", CompleteName: "All / Audio"},
			{ID: 4, Name: "Watches", ParentPath: "1/4/", CompleteName: "All / Watches"},
			{ID: 5, Name: "CMF", ParentPath: "1/5/", CompleteName: "All / CMF"},
			{ID: 6, Name: "Accessories", ParentPath: "1/6/", CompleteName: "All / Accessories"},
		},
		Products: []domain.Product{
			{
				ID: 1, SKU: "SKU-1", Barcode: "890100000101", Name: "Phone (4a) Pro",
				Description: "Precision transparent pro smartphone featuring periscope optics, 12GB RAM, 256GB storage, and signature Glyph Interface.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 579.00, OldPrice: 629.00, StandardPrice: 335.00, SaleDiscountPct: 8,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-4a-pro", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/Phone-4a-Pro-Pink.png?v=1771948206&width=2000&height=2000&crop=center",
				Tags: []string{"flagship", "glyph", "5g"},
				Attributes: map[string]string{
					"Color": "Pink", "Swatches": "#E8DAE0,#1E232B,#D9D9D9", "Capacity": "12+256GB", "Display": `6.77" AMOLED 120Hz`,
				},
				Weight: 0.209, Tracking: "serial",
			},
			{
				ID: 2, SKU: "SKU-2", Barcode: "890100000102", Name: "Phone (4a)",
				Description: "Sculpted transparent rear glass smartphone with custom dual-tone Glyph light strips and 50MP triple camera array.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 449.00, OldPrice: 479.00, StandardPrice: 255.00, SaleDiscountPct: 6,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-4a", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/Phone-4a-White.png?v=1771948069&width=2000&height=2000&crop=center",
				Tags: []string{"new", "glyph", "5g"},
				Attributes: map[string]string{
					"Color": "White", "Swatches": "#FBFBFB,#F3DCE3,#1E232B,#3B6C94", "Capacity": "12+256GB", "Display": `6.77" AMOLED 120Hz`,
				},
				Weight: 0.199, Tracking: "serial",
			},
			{
				ID: 3, SKU: "SKU-3", Barcode: "890100000103", Name: "Phone (4b)",
				Description: "Essential transparent 5G smartphone engineered for clean daily performance, Glyph notifications, and all-day battery endurance.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 299.00, OldPrice: 329.00, StandardPrice: 170.00, SaleDiscountPct: 9,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-4b", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/product-thumbnail-blue.webp?v=1782912563&width=2000&height=2000&crop=center",
				Tags: []string{"glyph", "5g"},
				Attributes: map[string]string{
					"Color": "Blue", "Swatches": "#4990C2,#FBFBFB,#25292E", "Capacity": "8+128GB", "Display": `6.67" AMOLED 120Hz`,
				},
				Weight: 0.188, Tracking: "serial",
			},
			{
				ID: 4, SKU: "SKU-4", Barcode: "890100000104", Name: "Ear (a)",
				Description: "Everyday Hi-Res wireless earbuds with 45 dB Smart Active Noise Cancellation and up to 42.5 hours playback.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 49.00, OldPrice: 59.00, StandardPrice: 24.00, SaleDiscountPct: 17,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "ear-a", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/0000s_0026_Ear-a-white.png?v=1753438274&width=2000&height=2000&crop=center",
				Tags: []string{"earbuds", "anc"},
				Attributes: map[string]string{
					"Color": "White", "Swatches": "#FBFBFB,#0A0A0A,#F7BA0B", "ANC": "45 dB Smart", "Battery": "42.5 hrs",
				},
				Weight: 0.049, Tracking: "lot",
			},
			{
				ID: 5, SKU: "SKU-5", Barcode: "890100000105", Name: "Headphone (1) Pro",
				Description: "Studio-level precision over-ear wireless flagship crafted with acoustic glass shells, CNC aluminum yoke, and spatial audio.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 349.00, OldPrice: 379.00, StandardPrice: 182.00, SaleDiscountPct: 8,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "headphone-1-pro", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/headphone-1-pro-black.webp?v=1790058506&width=2000&height=2000&crop=center",
				Tags: []string{"headphones", "flagship"},
				Attributes: map[string]string{
					"Color": "Black", "Swatches": "#2F3234,#FBFBFB", "ANC": "Adaptive Pro", "Battery": "55 hrs",
				},
				Weight: 0.278, Tracking: "serial",
			},
			{
				ID: 6, SKU: "SKU-6", Barcode: "890100000106", Name: "Ear (3a)",
				Description: "Expressive transparent-stem wireless earbuds tuned for vivid bass, multipoint Bluetooth 5.4, and pocket-ready acoustics.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 99.00, OldPrice: 109.00, StandardPrice: 46.00, SaleDiscountPct: 9,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "ear-3a", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/product-thumbnail-pink.png?v=1782317092&width=1000&height=1000&crop=center",
				Tags: []string{"earbuds", "anc"},
				Attributes: map[string]string{
					"Color": "Pink", "Swatches": "#D65189,#FBFBFB,#2F3234,#FAD841", "ANC": "48 dB Hybrid", "Battery": "40 hrs",
				},
				Weight: 0.051, Tracking: "lot",
			},
			{
				ID: 7, SKU: "SKU-7", Barcode: "890100000107", Name: "CMF Watch 3 Pro",
				Description: "Precision aluminum smartwatch with interchangeable bezels, auto-brightness AMOLED dial, built-in dual-band GPS, and health sensors.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 4,
				ListPrice: 99.00, OldPrice: 119.00, StandardPrice: 48.00, SaleDiscountPct: 17,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-watch-3-pro", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/20260911-113857.webp?v=1789126072&width=2000&height=2000&crop=center",
				Tags: []string{"cmf", "watches"},
				Attributes: map[string]string{
					"Color": "Light Green", "Swatches": "#ABC4C0,#F9423A,#C7C8CA,#494D53", "Display": `1.43" AMOLED`, "Battery": "13 days",
				},
				Weight: 0.048, Tracking: "serial",
			},
			{
				ID: 8, SKU: "SKU-8", Barcode: "890100000108", Name: "Phone (3)",
				Description: "Flagship transparent smartphone featuring dot-matrix rear instrumentation, pro-grade optics, and custom flagship silicon.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 699.00, OldPrice: 749.00, StandardPrice: 410.00, SaleDiscountPct: 7,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-3", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/0000s_0011_Phone-3-white.png?v=1753434595&width=2000&height=2000&crop=center",
				Tags: []string{"flagship"},
				Attributes: map[string]string{
					"Color": "White", "Swatches": "#FBFBFB,#1E232B", "Capacity": "12+256GB", "Display": `6.7" LTPO OLED`,
				},
				Weight: 0.205, Tracking: "serial",
			},
			{
				ID: 9, SKU: "SKU-9", Barcode: "890100000109", Name: "CMF Speaker M",
				Description: "Boosted portable Bluetooth speaker with two-driver acoustic system, tactile rotary control dial, custom EQ, and 18-hour playback.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 99.00, OldPrice: 119.00, StandardPrice: 51.00, SaleDiscountPct: 17,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-speaker-m", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/cmf-speaker-m-orange-thumbnail.webp?v=1791613714&width=2000&height=2000&crop=center",
				Tags: []string{"cmf", "speakers"},
				Attributes: map[string]string{
					"Color": "Orange", "Swatches": "#F9423A,#009E92,#494D53,#E4E3DD", "Battery": "18 hrs", "Protection": "IP67",
				},
				Weight: 0.640, Tracking: "serial",
			},
			{
				ID: 10, SKU: "SKU-10", Barcode: "890100000110", Name: "CMF Buds Pro 2",
				Description: "Dual-driver wireless earbuds featuring a customizable tactile Smart Dial integrated into the case for instant volume and ANC control.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 59.00, OldPrice: 69.00, StandardPrice: 26.00, SaleDiscountPct: 14,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-buds-pro-2", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/0000s_0070_CMF-Buds-Pro-2-case-lightgrey.png?v=1753437680&width=2000&height=2000&crop=center",
				Tags: []string{"cmf", "earbuds"},
				Attributes: map[string]string{
					"Color": "Light Grey", "Swatches": "#F3F4F5,#F9423A,#494D53,#375998", "ANC": "50 dB Hybrid", "Case": "Smart Dial",
				},
				Weight: 0.046, Tracking: "lot",
			},
			{
				ID: 11, SKU: "SKU-11", Barcode: "890100000111", Name: "CMF Speaker S",
				Description: "Compact portable speaker with corner lanyard loop, precision tactile dial, weather sealing, and punchy full-range clarity.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 49.00, OldPrice: 59.00, StandardPrice: 25.00, SaleDiscountPct: 17,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-speaker-s", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/cmf-speaker-s-turquoise-thumbnail_db5fcdd9-7eea-4722-9d0e-622545d00854.webp?v=1791613802&width=2000&height=2000&crop=center",
				Tags: []string{"cmf", "speakers"},
				Attributes: map[string]string{
					"Color": "Turquoise", "Swatches": "#009E92,#494D53,#E4E3DD,#F9423A", "Battery": "14 hrs", "Protection": "IP67",
				},
				Weight: 0.380, Tracking: "serial",
			},
			{
				ID: 12, SKU: "SKU-12", Barcode: "890100000112", Name: "Headphone (1)",
				Description: "Over-ear acoustic flagship sculpted from anodized aluminum and transparent shells with spatial audio and 50-hour endurance.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 249.00, OldPrice: 279.00, StandardPrice: 128.00, SaleDiscountPct: 11,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "headphone-1", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/headphone-1-white-3_4-view-thumbnail.webp?v=1788847549&width=2000&height=2000&crop=center",
				Tags: []string{"headphones"},
				Attributes: map[string]string{
					"Color": "White", "Swatches": "#FBFBFB,#2F3234", "Style": "Over-Ear", "Battery": "50 hrs",
				},
				Weight: 0.268, Tracking: "serial",
			},
			{
				ID: 13, SKU: "SKU-13", Barcode: "890100000113", Name: "Headphone (a)",
				Description: "Playful lightweight over-ear headphones in vibrant anodized finishes with custom EQ, tactile paddles, and fast USB-C charging.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 149.00, OldPrice: 169.00, StandardPrice: 74.00, SaleDiscountPct: 12,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "headphone-a", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/headphone-a-yellow-3_4-view-thumbnail.webp?v=1788847550&width=2000&height=2000&crop=center",
				Tags: []string{"headphones"},
				Attributes: map[string]string{
					"Color": "Yellow", "Swatches": "#EED723,#FBFBFB,#2F3234,#D9BAC4", "Style": "Over-Ear", "Battery": "45 hrs",
				},
				Weight: 0.242, Tracking: "serial",
			},
			{
				ID: 14, SKU: "SKU-14", Barcode: "890100000114", Name: "Ear (open)",
				Description: "Zero-pressure Open Sound Technology earphones with flexible nickel-titanium ear hooks and ultra-slim 19mm transparent case.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 89.00, OldPrice: 99.00, StandardPrice: 44.00, SaleDiscountPct: 10,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "ear-open", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/ear-open-plp.png?v=1777975269&width=2000&height=2000&crop=center",
				Tags: []string{"earbuds"},
				Attributes: map[string]string{
					"Color": "Blue", "Swatches": "#6191B4,#FBFBFB", "Fit": "Open-Wear", "Battery": "30 hrs",
				},
				Weight: 0.064, Tracking: "lot",
			},
			{
				ID: 15, SKU: "SKU-15", Barcode: "890100000115", Name: "CMF Power 140W GaN",
				Description: "High-output 140W GaN wall adapter with 3 USB-C PD 3.1 ports for simultaneous laptop, phone, and audio fast charging.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 6,
				ListPrice: 65.00, OldPrice: 75.00, StandardPrice: 31.00, SaleDiscountPct: 13,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-power-140w", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/0000s_0046_CMF-Power-140-GAN-_UK_-NEW.png?v=1753436680&width=2000&height=2000&crop=center",
				Tags: []string{"cmf", "accessories"},
				Attributes: map[string]string{
					"Color": "Dark Grey", "Swatches": "#2F3234", "Output": "140W 3-Port", "Tech": "GaN III",
				},
				Weight: 0.240, Tracking: "none",
			},
			{
				ID: 16, SKU: "SKU-16", Barcode: "890100000116", Name: "CMF Power 100W GaN",
				Description: "Compact 100W multi-port GaN travel charger engineered with intelligent power allocation across dual USB-C and USB-A outputs.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 6,
				ListPrice: 49.00, OldPrice: 55.00, StandardPrice: 22.00, SaleDiscountPct: 11,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-power-100w", ImageURL: "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/0000s_0050_CMF-Power-100-GAN-_UK.png?v=1753436751&width=2000&height=2000&crop=center",
				Tags: []string{"cmf", "accessories"},
				Attributes: map[string]string{
					"Color": "Dark Grey", "Swatches": "#2F3234", "Output": "100W 3-Port", "Tech": "GaN III",
				},
				Weight: 0.190, Tracking: "none",
			},
		},
		Quantities: map[string]float64{
			"SKU-1":  118,
			"SKU-2":  328,
			"SKU-3":  118,
			"SKU-4":  26, // Low-stock audio item near threshold (min 30)
			"SKU-5":  42,
			"SKU-6":  95,
			"SKU-7":  64,
			"SKU-8":  14, // Low-stock flagship phone (14 < min 20)
			"SKU-9":  85,
			"SKU-10": 140,
			"SKU-11": 48,
			"SKU-12": 34,
			"SKU-13": 75,
			"SKU-14": 90,
			"SKU-15": 210,
			"SKU-16": 260,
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
			{SKU: "SKU-9", Min: 25, Max: 140},
			{SKU: "SKU-10", Min: 30, Max: 200},
			{SKU: "SKU-11", Min: 15, Max: 80},
			{SKU: "SKU-12", Min: 15, Max: 75},
			{SKU: "SKU-13", Min: 20, Max: 110},
			{SKU: "SKU-14", Min: 25, Max: 120},
			{SKU: "SKU-15", Min: 40, Max: 300},
			{SKU: "SKU-16", Min: 50, Max: 400},
		},
	}
}

func DefaultSuppliers() []domain.Supplier {
	return []domain.Supplier{
		{ID: 1, Name: "Shenzhen Precision Acoustics", Code: "SUP-SPA", Email: "supply@precision-acoustics.cn", Phone: "+86 755 8600 4100", CountryCode: "CN", City: "Shenzhen", LeadTimeDay: 5, Active: true, Notes: "Acoustic drivers, ANC earbuds, over-ear headphones, and CMF speakers"},
		{ID: 2, Name: "London Industrial Assembly", Code: "SUP-LIA", Email: "ops@london-assembly.co.uk", Phone: "+44 20 7946 0820", CountryCode: "UK", City: "London", LeadTimeDay: 4, Active: true, Notes: "Smartphone final assembly, Glyph glass enclosures, and flagship QC"},
		{ID: 3, Name: "Taipei Semiconductor & Power", Code: "SUP-TSP", Email: "orders@taipei-semi.tw", Phone: "+886 2 2655 9010", CountryCode: "TW", City: "Taipei", LeadTimeDay: 6, Active: true, Notes: "GaN power adapters and AMOLED smartwatch modules"},
	}
}

func DefaultProductSuppliers() []domain.ProductSupplierInfo {
	return []domain.ProductSupplierInfo{
		{ID: 1, ProductID: 1, SKU: "SKU-1", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P4AP-256", MinQty: 10, Price: 325.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 2, ProductID: 2, SKU: "SKU-2", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P4A-256", MinQty: 10, Price: 245.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 3, ProductID: 3, SKU: "SKU-3", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P4B-128", MinQty: 10, Price: 165.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 4, ProductID: 4, SKU: "SKU-4", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-EARA-WHT", MinQty: 20, Price: 22.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 5, ProductID: 5, SKU: "SKU-5", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-HP1P-BLK", MinQty: 10, Price: 176.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 6, ProductID: 6, SKU: "SKU-6", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-EAR3A-PNK", MinQty: 15, Price: 44.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 7, ProductID: 7, SKU: "SKU-7", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-CW3P-GRN", MinQty: 15, Price: 46.00, Currency: "USD", DelayDays: 6, Sequence: 1},
		{ID: 8, ProductID: 8, SKU: "SKU-8", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P3-256", MinQty: 10, Price: 398.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 9, ProductID: 9, SKU: "SKU-9", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-CMFSM-ORG", MinQty: 15, Price: 48.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 10, ProductID: 10, SKU: "SKU-10", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-CMFB2P-GRY", MinQty: 25, Price: 25.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 11, ProductID: 11, SKU: "SKU-11", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-CMFSS-TRQ", MinQty: 15, Price: 23.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 12, ProductID: 12, SKU: "SKU-12", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-HP1-WHT", MinQty: 10, Price: 124.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 13, ProductID: 13, SKU: "SKU-13", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-HPA-YLW", MinQty: 15, Price: 71.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 14, ProductID: 14, SKU: "SKU-14", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-EAROPN-BLU", MinQty: 15, Price: 42.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 15, ProductID: 15, SKU: "SKU-15", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-GAN140-BLK", MinQty: 25, Price: 29.00, Currency: "USD", DelayDays: 6, Sequence: 1},
		{ID: 16, ProductID: 16, SKU: "SKU-16", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-GAN100-BLK", MinQty: 30, Price: 21.00, Currency: "USD", DelayDays: 6, Sequence: 1},
	}
}
