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

// DefaultSeed returns the curated Nothing & CMF hardware and accessories catalog.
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
				ID: 1, SKU: "SKU-1", Barcode: "890100000101", Name: "Phone (3a) Pro",
				Description: "Transparent matte-grey flagship featuring a 50MP periscope telephoto camera, 6.77-inch 120Hz AMOLED display, and curved Glyph Interface lighting.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 459.00, OldPrice: 499.00, StandardPrice: 265.00, SaleDiscountPct: 8,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-3a-pro", ImageURL: "/products/phone-3a-pro.png",
				Tags: []string{"flagship", "glyph", "periscope", "5g"},
				Attributes: map[string]string{
					"Color": "Grey", "Storage": "256GB", "RAM": "12GB", "Display": `6.77" AMOLED 120Hz`,
				},
				Weight: 0.211, Tracking: "serial",
			},
			{
				ID: 2, SKU: "SKU-2", Barcode: "890100000102", Name: "Phone (3a)",
				Description: "Precision transparent rear glass smartphone with Snapdragon 7s Gen 3 performance, triple 50MP camera system, and dual-tone Glyph light strips.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 379.00, OldPrice: 399.00, StandardPrice: 215.00, SaleDiscountPct: 5,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-3a", ImageURL: "/products/phone-3a.png",
				Tags: []string{"new", "glyph", "5g"},
				Attributes: map[string]string{
					"Color": "White", "Storage": "256GB", "RAM": "12GB", "Display": `6.77" AMOLED 120Hz`,
				},
				Weight: 0.201, Tracking: "serial",
			},
			{
				ID: 3, SKU: "SKU-3", Barcode: "890100000103", Name: "Phone (2a) Plus",
				Description: "Metallic Nano-finish transparent unibody powered by custom MediaTek Dimensity 7350 Pro and dual 50MP front and rear optics.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 399.00, OldPrice: 429.00, StandardPrice: 225.00, SaleDiscountPct: 7,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-2a-plus", ImageURL: "/products/phone-2a-plus.svg",
				Tags: []string{"glyph", "metallic", "5g"},
				Attributes: map[string]string{
					"Color": "Metallic Grey", "Storage": "256GB", "RAM": "12GB", "Chip": "Dimensity 7350 Pro",
				},
				Weight: 0.190, Tracking: "serial",
			},
			{
				ID: 4, SKU: "SKU-4", Barcode: "890100000104", Name: "Ear (a)",
				Description: "Everyday Hi-Res wireless earbuds in iconic signal yellow with 45 dB Smart Active Noise Cancellation and up to 42.5 hours playback.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 99.00, OldPrice: 109.00, StandardPrice: 46.00, SaleDiscountPct: 9,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "ear-a", ImageURL: "/products/ear-a.svg",
				Tags: []string{"anc", "hi-res", "yellow"},
				Attributes: map[string]string{
					"Color": "Yellow", "ANC": "45 dB Smart", "Battery": "42.5 hrs",
				},
				Weight: 0.049, Tracking: "lot",
			},
			{
				ID: 5, SKU: "SKU-5", Barcode: "890100000105", Name: "Ear",
				Description: "Flagship transparent acoustic earbuds engineered with a custom 11mm ceramic driver, LDAC/LHDC Hi-Res lossless audio, and adaptive ANC.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 149.00, OldPrice: 169.00, StandardPrice: 72.00, SaleDiscountPct: 12,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "ear", ImageURL: "/products/ear.svg",
				Tags: []string{"flagship", "ceramic", "anc", "hi-res"},
				Attributes: map[string]string{
					"Color": "White", "Driver": "11mm Ceramic", "ANC": "45 dB",
				},
				Weight: 0.052, Tracking: "lot",
			},
			{
				ID: 6, SKU: "SKU-6", Barcode: "890100000106", Name: "Ear (open)",
				Description: "Zero-pressure Open Sound Technology earphones with flexible nickel-titanium ear hooks and ultra-slim 19mm transparent charging case.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 149.00, OldPrice: 159.00, StandardPrice: 74.00, SaleDiscountPct: 6,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "ear-open", ImageURL: "/products/ear-open.svg",
				Tags: []string{"open-wear", "ultra-light"},
				Attributes: map[string]string{
					"Color": "White", "Fit": "Open-Wear", "Battery": "30 hrs",
				},
				Weight: 0.064, Tracking: "lot",
			},
			{
				ID: 7, SKU: "SKU-7", Barcode: "890100000107", Name: "CMF Watch Pro 2",
				Description: "Precision aluminum smartwatch with interchangeable bezel system, 1.32-inch auto-brightness AMOLED dial, built-in multi-system GPS, and Bluetooth calling.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 4,
				ListPrice: 69.00, OldPrice: 79.00, StandardPrice: 34.00, SaleDiscountPct: 13,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-watch-pro-2", ImageURL: "/products/cmf-watch-pro-2.svg",
				Tags: []string{"cmf", "amoled", "gps"},
				Attributes: map[string]string{
					"Color": "Dark Grey", "Display": `1.32" AMOLED`, "Bezel": "Interchangeable",
				},
				Weight: 0.048, Tracking: "serial",
			},
			{
				ID: 8, SKU: "SKU-8", Barcode: "890100000108", Name: "Phone (2)",
				Description: "Flagship Snapdragon 8+ Gen 1 powerhouse featuring sculpted transparent Gorilla Glass, wireless charging coil display, and multi-zone Glyph Interface.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 2,
				ListPrice: 599.00, OldPrice: 699.00, StandardPrice: 350.00, SaleDiscountPct: 14,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "phone-2", ImageURL: "/products/phone-2.svg",
				Tags: []string{"flagship", "glyph", "snapdragon"},
				Attributes: map[string]string{
					"Color": "Dark Grey", "Storage": "256GB", "Chip": "Snapdragon 8+ Gen 1",
				},
				Weight: 0.201, Tracking: "serial",
			},
			{
				ID: 9, SKU: "SKU-9", Barcode: "890100000109", Name: "CMF Phone 1",
				Description: "Modular everyday smartphone built with exposed stainless steel thumb-screws, interchangeable matte orange back plates, Accessory Point dial, and 120Hz AMOLED.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 199.00, OldPrice: 219.00, StandardPrice: 112.00, SaleDiscountPct: 9,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-phone-1", ImageURL: "/products/cmf-phone-1.svg",
				Tags: []string{"cmf", "modular", "5g"},
				Attributes: map[string]string{
					"Color": "Orange", "Storage": "128GB", "Back": "Interchangeable",
				},
				Weight: 0.197, Tracking: "serial",
			},
			{
				ID: 10, SKU: "SKU-10", Barcode: "890100000110", Name: "CMF Buds Pro 2",
				Description: "Dual-driver acoustic earbuds featuring a customizable tactile Smart Dial integrated into the case for instant volume and ANC control.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 5,
				ListPrice: 59.00, OldPrice: 69.00, StandardPrice: 26.00, SaleDiscountPct: 14,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-buds-pro-2", ImageURL: "/products/cmf-buds-pro-2.svg",
				Tags: []string{"cmf", "smart-dial", "anc"},
				Attributes: map[string]string{
					"Color": "Orange", "ANC": "50 dB Hybrid", "Case": "Smart Dial",
				},
				Weight: 0.046, Tracking: "lot",
			},
			{
				ID: 11, SKU: "SKU-11", Barcode: "890100000111", Name: "CMF Watch Pro 2 (Orange)",
				Description: "Signature liquid-silicone orange edition with brushed aluminum case, interchangeable curved bezel, gesture controls, and 11-day battery endurance.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 4,
				ListPrice: 69.00, OldPrice: 79.00, StandardPrice: 34.00, SaleDiscountPct: 13,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cmf-watch-pro-2-orange", ImageURL: "/products/cmf-watch-pro-2-orange.svg",
				Tags: []string{"cmf", "amoled", "gps"},
				Attributes: map[string]string{
					"Color": "Orange", "Display": `1.32" AMOLED`, "Strap": "Liquid Silicone",
				},
				Weight: 0.048, Tracking: "serial",
			},
			{
				ID: 12, SKU: "SKU-12", Barcode: "890100000112", Name: "Headphone (1)",
				Description: "Over-ear acoustic flagship sculpted from anodized aluminum and smoked transparent shells with adaptive spatial audio and 50-hour battery life.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 3,
				ListPrice: 249.00, OldPrice: 279.00, StandardPrice: 128.00, SaleDiscountPct: 11,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "headphone-1", ImageURL: "/products/headphone-1.svg",
				Tags: []string{"over-ear", "flagship", "spatial", "anc"},
				Attributes: map[string]string{
					"Color": "Silver", "Style": "Over-Ear", "Battery": "50 hrs",
				},
				Weight: 0.268, Tracking: "serial",
			},
			{
				ID: 13, SKU: "SKU-13", Barcode: "890100000113", Name: "Power (65W) GaN",
				Description: "Compact GaN III fast wall charger with 2 USB-C PD ports and 1 USB-A output engineered for Phone, Watch, Audio, and ultrabook charging.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 6,
				ListPrice: 39.00, OldPrice: 45.00, StandardPrice: 17.00, SaleDiscountPct: 13,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "power-65w", ImageURL: "/products/power-65w.svg",
				Tags: []string{"cmf", "gan", "fast-charge"},
				Attributes: map[string]string{
					"Color": "Dark Grey", "Output": "65W 3-Port", "Tech": "GaN III",
				},
				Weight: 0.150, Tracking: "none",
			},
			{
				ID: 14, SKU: "SKU-14", Barcode: "890100000114", Name: "Cable (c-c) 180cm",
				Description: "Double-woven white USB-C to USB-C 100W Power Delivery lead terminated with signature transparent polycarbonate connector housings.",
				Type: domain.ProductTypeConsu, IsStorable: true, CategoryID: 6,
				ListPrice: 25.00, OldPrice: 29.00, StandardPrice: 9.50, SaleDiscountPct: 14,
				UoMName: "Units", Active: true, SaleOK: true,
				ImageTag: "cable-cc", ImageURL: "/products/cable-cc.svg",
				Tags: []string{"transparent", "usb-c"},
				Attributes: map[string]string{
					"Color": "Transparent", "Length": "180cm", "Rating": "100W PD",
				},
				Weight: 0.058, Tracking: "none",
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
			"SKU-8":  14, // Low-stock alert active by default (14 < min 20)
			"SKU-9":  85,
			"SKU-10": 140,
			"SKU-11": 48,
			"SKU-12": 34,
			"SKU-13": 210,
			"SKU-14": 260,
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
			{SKU: "SKU-13", Min: 40, Max: 300},
			{SKU: "SKU-14", Min: 50, Max: 400},
		},
	}
}

func DefaultSuppliers() []domain.Supplier {
	return []domain.Supplier{
		{ID: 1, Name: "Shenzhen Precision Acoustics", Code: "SUP-SPA", Email: "supply@precision-acoustics.cn", Phone: "+86 755 8600 4100", CountryCode: "CN", City: "Shenzhen", LeadTimeDay: 5, Active: true, Notes: "Acoustic drivers, ANC earbuds, and CMF audio assembly"},
		{ID: 2, Name: "London Industrial Assembly", Code: "SUP-LIA", Email: "ops@london-assembly.co.uk", Phone: "+44 20 7946 0820", CountryCode: "UK", City: "London", LeadTimeDay: 4, Active: true, Notes: "Smartphone final assembly, Glyph glass enclosures, and flagship QC"},
		{ID: 3, Name: "Taipei Semiconductor & Power", Code: "SUP-TSP", Email: "orders@taipei-semi.tw", Phone: "+886 2 2655 9010", CountryCode: "TW", City: "Taipei", LeadTimeDay: 6, Active: true, Notes: "GaN power electronics, AMOLED watch modules, and braided PD cables"},
	}
}

func DefaultProductSuppliers() []domain.ProductSupplierInfo {
	return []domain.ProductSupplierInfo{
		{ID: 1, ProductID: 1, SKU: "SKU-1", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P3AP-256", MinQty: 10, Price: 260.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 2, ProductID: 2, SKU: "SKU-2", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P3A-256", MinQty: 10, Price: 210.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 3, ProductID: 3, SKU: "SKU-3", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P2AP-256", MinQty: 10, Price: 220.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 4, ProductID: 4, SKU: "SKU-4", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-EARA-YLW", MinQty: 20, Price: 44.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 5, ProductID: 5, SKU: "SKU-5", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-EAR-CER", MinQty: 15, Price: 70.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 6, ProductID: 6, SKU: "SKU-6", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-EAROPN", MinQty: 15, Price: 72.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 7, ProductID: 7, SKU: "SKU-7", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-WP2-GRY", MinQty: 20, Price: 32.00, Currency: "USD", DelayDays: 6, Sequence: 1},
		{ID: 8, ProductID: 8, SKU: "SKU-8", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-P2-256", MinQty: 10, Price: 340.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 9, ProductID: 9, SKU: "SKU-9", SupplierID: 2, SupplierName: "London Industrial Assembly", VendorCode: "LIA-CMFP1-ORG", MinQty: 15, Price: 108.00, Currency: "USD", DelayDays: 4, Sequence: 1},
		{ID: 10, ProductID: 10, SKU: "SKU-10", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-CMFB2-ORG", MinQty: 25, Price: 25.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 11, ProductID: 11, SKU: "SKU-11", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-WP2-ORG", MinQty: 20, Price: 32.00, Currency: "USD", DelayDays: 6, Sequence: 1},
		{ID: 12, ProductID: 12, SKU: "SKU-12", SupplierID: 1, SupplierName: "Shenzhen Precision Acoustics", VendorCode: "SPA-HP1-SLV", MinQty: 10, Price: 124.00, Currency: "USD", DelayDays: 5, Sequence: 1},
		{ID: 13, ProductID: 13, SKU: "SKU-13", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-GAN65-BLK", MinQty: 30, Price: 16.00, Currency: "USD", DelayDays: 6, Sequence: 1},
		{ID: 14, ProductID: 14, SKU: "SKU-14", SupplierID: 3, SupplierName: "Taipei Semiconductor & Power", VendorCode: "TSP-USBC180", MinQty: 40, Price: 8.50, Currency: "USD", DelayDays: 6, Sequence: 1},
	}
}
