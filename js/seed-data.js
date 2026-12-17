/**
 * NEXUS // TECH — Factory Seed Dataset
 * Used to initialize Local DB mode (GitHub Pages / file://) and synchronize initial catalog schema.
 */
window.NEXUS_SEED_DATA = {
  categories: [
    { id: "laptops", name: "Laptops & Workstations", icon: "laptop" },
    { id: "components", name: "GPUs & Components", icon: "cpu" },
    { id: "monitors", name: "OLED Displays", icon: "monitor" },
    { id: "peripherals", name: "Keyboards & Mice", icon: "keyboard" },
    { id: "audio", name: "Studio & ANC Audio", icon: "headphones" },
    { id: "mobile", name: "Mobile & Wearables", icon: "smartphone" }
  ],
  products: [
    {
      id: "prod-nx-blade16",
      sku: "NX-LP-16X",
      name: "Nexus Blade 16 Pro OLED",
      category: "laptops",
      brand: "NEXUS LABS",
      price: 2499,
      originalPrice: 2799,
      stock: 14,
      rating: 4.9,
      reviewCount: 48,
      featured: true,
      badge: "FLAGSHIP",
      image: "assets/images/prod-laptop.png",
      shortDesc: "16\" 240Hz 4K Tandem OLED creator & gaming ultrabook in CNC obsidian aluminum.",
      description: "Engineered from a single block of aerospace-grade anodized aluminum, the Nexus Blade 16 Pro pairs next-gen neural silicon with vapor-chamber thermal architecture and a factory-calibrated 240Hz Tandem OLED display.",
      specs: {
        "Processor": "16-Core Neural X9 Ultra (5.6 GHz)",
        "Graphics": "RTX 5080 Mobile 16GB GDDR7",
        "Display": "16.0\" 3840x2400 OLED, 240Hz, 1000 nits HDR",
        "Battery": "99.9Wh Fast-Charge USB-C PD 3.1 (140W)",
        "Chassis": "1.85 kg Unibody CNC Obsidian Aluminum"
      },
      options: [
        {
          name: "Memory & Storage",
          choices: [
            { label: "32GB LPDDR5X / 1TB Gen5 SSD", priceDelta: 0 },
            { label: "64GB LPDDR5X / 2TB Gen5 SSD", priceDelta: 350 },
            { label: "96GB LPDDR5X / 4TB Gen5 SSD", priceDelta: 750 }
          ]
        }
      ],
      reviews: [
        { id: "rev-101", author: "Marcus V.", rating: 5, date: "2026-11-28", comment: "Zero chassis flex, whisper-quiet under Blender renders, and the OLED contrast is unreal." },
        { id: "rev-102", author: "Elena K.", rating: 5, date: "2026-12-04", comment: "Best dev & ML workstation laptop I have ever owned. Battery easily clears a full workday." }
      ]
    },
    {
      id: "prod-nx-rtx5090",
      sku: "NX-GPU-5090",
      name: "Vortex GeForce RTX 5090 Apex OC",
      category: "components",
      brand: "VORTEX SILICON",
      price: 1999,
      originalPrice: 2149,
      stock: 7,
      rating: 5.0,
      reviewCount: 64,
      featured: true,
      badge: "HOT",
      image: "assets/images/prod-gpu.png",
      shortDesc: "32GB GDDR7 flagship GPU with triple axial-flux fans & CNC gunmetal vapor shroud.",
      description: "Unleash path-traced 4K gaming and local LLM inference with 32GB of ultra-bandwidth GDDR7 memory, phase-change thermal pads, and dual-BIOS Silent/OC profiles.",
      specs: {
        "VRAM": "32GB GDDR7 (512-bit, 1.8 TB/s)",
        "Boost Clock": "2940 MHz (Apex OC Mode)",
        "Cooling": "3.2-Slot Vapor Chamber + Triple Axial Fans",
        "Outputs": "3x DisplayPort 2.1b (UHBR20), 2x HDMI 2.1b",
        "Power": "575W TGP (1x 12V-2x6 Reinforced Connector)"
      },
      options: [
        {
          name: "Edition",
          choices: [
            { label: "Standard Gunmetal OC", priceDelta: 0 },
            { label: "Liquid-Block Hybrid Edition", priceDelta: 220 }
          ]
        }
      ],
      reviews: [
        { id: "rev-103", author: "Devon R.", rating: 5, date: "2026-12-10", comment: "Runs 14C cooler than reference cards while boosting past 2.95 GHz out of the box." }
      ]
    },
    {
      id: "prod-nx-oled34",
      sku: "NX-MON-34QD",
      name: "AetherView 34\" Curved QD-OLED 240Hz",
      category: "monitors",
      brand: "AETHER OPTICS",
      price: 1099,
      originalPrice: 1299,
      stock: 19,
      rating: 4.8,
      reviewCount: 37,
      featured: true,
      badge: "SALE",
      image: "assets/images/prod-monitor.png",
      shortDesc: "3440x1440 1800R Gen-3 QD-OLED ultrawide with 0.03ms GtG & 90W USB-C KVM.",
      description: "True infinite contrast meets esports-grade 0.03ms pixel response. Built-in graphene heatsink cooling eliminates fan noise while integrated KVM + 90W USB-C powers single-cable laptop docking.",
      specs: {
        "Panel": "34\" 1800R Gen-3 QD-OLED (3440 x 1440)",
        "Refresh & Response": "240Hz / 0.03ms (GtG)",
        "Color Accuracy": "99.3% DCI-P3, Factory Delta E < 1.2",
        "Connectivity": "DP 2.1, 2x HDMI 2.1, USB-C (90W PD + KVM)",
        "Warranty": "3-Year Burn-In Shield Warranty"
      },
      options: [
        {
          name: "Screen Coating",
          choices: [
            { label: "TrueBlack Glossy AR", priceDelta: 0 },
            { label: "Nano-Matte Low Reflection", priceDelta: 50 }
          ]
        }
      ],
      reviews: [
        { id: "rev-104", author: "Sora T.", rating: 5, date: "2026-12-01", comment: "Text clarity on this Gen-3 subpixel layout is razor sharp, and HDR highlights pop." }
      ]
    },
    {
      id: "prod-nx-key75",
      sku: "NX-KB-75HE",
      name: "Chronos 75% Hall-Effect CNC Keyboard",
      category: "peripherals",
      brand: "CHRONOS GEAR",
      price: 229,
      originalPrice: 259,
      stock: 32,
      rating: 4.9,
      reviewCount: 91,
      featured: true,
      badge: "BESTSELLER",
      image: "assets/images/prod-keyboard.png",
      shortDesc: "Rapid-Trigger magnetic switches, gasket-mounted 6063 aluminum case & 8KHz wireless.",
      description: "Precision CNC-machined 1.9kg aluminum chassis with silicone gasket isolation, adjustable 0.1mm-4.0mm magnetic Hall-Effect switches, and browser-based keymap configuration.",
      specs: {
        "Layout": "75% Exploded (82 Keys + Rotary Encoder)",
        "Switches": "Chronos Magnetic Linear (0.1mm Rapid Trigger)",
        "Polling Rate": "8000Hz Wired / 4000Hz 2.4GHz Wireless",
        "Keycaps": "Double-Shot PBT Cherry Profile (1.6mm)",
        "Battery": "6000mAh (Up to 180 Hours LED Off)"
      },
      options: [
        {
          name: "Switch Weight",
          choices: [
            { label: "Magnetic Linear 42g", priceDelta: 0 },
            { label: "Magnetic Silent Tactile 50g", priceDelta: 15 }
          ]
        }
      ],
      reviews: [
        { id: "rev-105", author: "Liam H.", rating: 5, date: "2026-11-22", comment: "Sounds like creamy marble straight from the box—no modding needed." }
      ]
    },
    {
      id: "prod-nx-anc1",
      sku: "NX-AUD-ANC1",
      name: "Pulse One Titanium Lossless ANC",
      category: "audio",
      brand: "PULSE ACOUSTICS",
      price: 379,
      originalPrice: 429,
      stock: 25,
      rating: 4.8,
      reviewCount: 53,
      featured: false,
      badge: "NEW",
      image: "assets/images/prod-headphones.png",
      shortDesc: "50mm graphene planar drivers, adaptive -48dB ANC, USB-C 24-bit/96kHz lossless audio.",
      description: "Crafted with brushed titanium yokes and memory-foam lambskin pads, Pulse One delivers audiophile planar clarity with adaptive hybrid noise cancellation and 60-hour endurance.",
      specs: {
        "Drivers": "50mm Carbon-Graphene Dynamic Planar",
        "Noise Cancellation": "8-Mic Adaptive Hybrid ANC (-48dB)",
        "Codecs": "aptX Lossless, LDAC, AAC, USB-C 24-bit/96kHz",
        "Battery Life": "60h ANC On / 85h ANC Off (5m = 6h Fast Charge)",
        "Weight": "268g Ergonomic Titanium Frame"
      },
      options: [
        {
          name: "Finish",
          choices: [
            { label: "Obsidian Titanium", priceDelta: 0 },
            { label: "Brushed Raw Titanium", priceDelta: 20 }
          ]
        }
      ],
      reviews: []
    },
    {
      id: "prod-nx-phone1",
      sku: "NX-MOB-X1",
      name: "Nexus Phone X1 Titanium 5G",
      category: "mobile",
      brand: "NEXUS LABS",
      price: 1199,
      originalPrice: 1199,
      stock: 18,
      rating: 4.9,
      reviewCount: 42,
      featured: true,
      badge: "NEW",
      image: "assets/images/prod-phone.png",
      shortDesc: "Grade-5 titanium frame, 1-inch periscope triple camera, 6.8\" 144Hz LTPO OLED.",
      description: "Zero-bloat flagship mobile computing with a 1-inch main optical sensor, 5x telemacro periscope lens, silicon-carbon 6000mAh battery, and desktop DisplayPort output over USB 3.2 Gen2.",
      specs: {
        "Display": "6.82\" QHD+ 1-144Hz LTPO AMOLED (3200 nits)",
        "SoC": "3nm Octa-Core Titan G4 + Dedicated ISP",
        "Camera System": "50MP 1\" Main + 64MP 5x Periscope + 50MP Ultrawide",
        "Battery": "6000mAh Silicon-Carbon (100W Wired / 50W Qi2)",
        "Protection": "IP69 Dust/Water + Ceramic Shield Glass"
      },
      options: [
        {
          name: "Storage Capacity",
          choices: [
            { label: "16GB RAM / 256GB UFS 4.1", priceDelta: 0 },
            { label: "16GB RAM / 512GB UFS 4.1", priceDelta: 120 },
            { label: "24GB RAM / 1TB UFS 4.1", priceDelta: 260 }
          ]
        }
      ],
      reviews: []
    },
    {
      id: "prod-nx-mouse",
      sku: "NX-PER-M42",
      name: "Spectre Air 42g Magnesium Mouse",
      category: "peripherals",
      brand: "CHRONOS GEAR",
      price: 139,
      originalPrice: 159,
      stock: 41,
      rating: 4.7,
      reviewCount: 68,
      featured: false,
      badge: "ULTRALIGHT",
      image: "assets/images/prod-mouse.png",
      shortDesc: "42-gram solid-shell magnesium alloy esports mouse with 3950 Ultra sensor & 8K dongle.",
      description: "Engineered with a thin-wall magnesium exoskeleton—no honeycomb holes on grip surfaces—paired with optical microswitches immune to double-clicking and an included 8000Hz wireless receiver.",
      specs: {
        "Weight": "42g (+/- 1g) Magnesium Alloy Shell",
        "Sensor": "PAW-3950 Ultra (30,000 DPI, 750 IPS)",
        "Switches": "Omron Optical (100M Clicks)",
        "Wireless": "8000Hz 2.4GHz Dongle Included + Bluetooth 5.4",
        "Skates": "100% Virgin Grade PTFE Rounded Edges"
      },
      options: [
        {
          name: "Grip Tape & Skates Bundle",
          choices: [
            { label: "Standard PTFE Skates", priceDelta: 0 },
            { label: "+ Sapphire Glass Skates Kit", priceDelta: 25 }
          ]
        }
      ],
      reviews: []
    },
    {
      id: "prod-nx-watch",
      sku: "NX-WRB-U2",
      name: "Apex Chrono Ultra Titanium Watch",
      category: "mobile",
      brand: "NEXUS LABS",
      price: 549,
      originalPrice: 599,
      stock: 15,
      rating: 4.8,
      reviewCount: 29,
      featured: false,
      badge: "SALE",
      image: "assets/images/prod-watch.png",
      shortDesc: "Sapphire crystal AMOLED, dual-band L1+L5 GPS, ECG telemetry & 18-day battery.",
      description: "Built for endurance athletes and engineers alike with DLC-coated Grade-5 titanium, offline topographic vector maps, sapphire solar assist ring, and full multi-OS notification sync.",
      specs: {
        "Case & Lens": "47mm Grade-5 Titanium + Flat Sapphire Crystal",
        "Display": "1.5\" LTPO AMOLED (2500 nits Always-On)",
        "Sensors": "ECG, SpO2, Skin Temp, Barometer, Dual-Freq GPS",
        "Water Rating": "10 ATM + EN13319 Dive Certified (40m)",
        "Battery": "Up to 18 Days Smart Mode / 65h Dual-Band GPS"
      },
      options: [
        {
          name: "Strap Style",
          choices: [
            { label: "Stealth Fluoroelastomer Band", priceDelta: 0 },
            { label: "Titanium Link Bracelet", priceDelta: 90 }
          ]
        }
      ],
      reviews: []
    },
    {
      id: "prod-nx-ssd",
      sku: "NX-STR-G5",
      name: "Velocity Gen5 NVMe SSD 2TB Heatsink",
      category: "components",
      brand: "VORTEX SILICON",
      price: 249,
      originalPrice: 289,
      stock: 4,
      rating: 4.9,
      reviewCount: 77,
      featured: false,
      badge: "LOW STOCK",
      image: "assets/images/prod-ssd.png",
      shortDesc: "14,500 MB/s PCIe 5.0 x4 M.2 SSD with low-profile CNC thermal fin heatsink.",
      description: "Saturate PCIe Gen5 bandwidth with 14.5 GB/s sequential reads, dedicated LPDDR4 DRAM cache, and a precision-milled low-profile aluminum heatsink compatible with desktops and consoles.",
      specs: {
        "Interface": "PCIe Gen5 x4, NVMe 2.0 (M.2 2280)",
        "Sequential Speed": "Up to 14,500 MB/s Read / 12,800 MB/s Write",
        "DRAM Cache": "2GB Dedicated Low-Power DDR4",
        "Endurance": "1,600 TBW (2TB) / 5-Year Warranty",
        "Cooling": "CNC Anodized Fin Heatsink (PS5 & ATX Ready)"
      },
      options: [
        {
          name: "Capacity",
          choices: [
            { label: "2TB Gen5 NVMe", priceDelta: 0 },
            { label: "4TB Gen5 NVMe", priceDelta: 190 }
          ]
        }
      ],
      reviews: []
    }
  ],
  coupons: [
    { code: "NEXUS10", type: "percent", value: 10, minSubtotal: 100, active: true, description: "10% off orders over $100" },
    { code: "CYBER50", type: "fixed", value: 50, minSubtotal: 500, active: true, description: "$50 instant rebate on $500+ hardware" },
    { code: "VIP20", type: "percent", value: 20, minSubtotal: 1500, active: true, description: "20% VIP Workstation Builder discount ($1500+)" }
  ],
  orders: [
    {
      id: "NX-2026-8410",
      createdAt: "2026-12-15T14:22:00Z",
      status: "Delivered",
      customer: {
        name: "Alex Mercer",
        email: "alex.mercer@example.com",
        phone: "+1 (555) 234-8891",
        address: "742 Evergreen Terrace, Suite 4B, Seattle, WA 98101"
      },
      shippingMethod: "express",
      paymentMethod: "card",
      couponCode: "NEXUS10",
      subtotal: 2728,
      discount: 272.8,
      shippingCost: 0,
      tax: 196.42,
      total: 2651.62,
      items: [
        { productId: "prod-nx-blade16", name: "Nexus Blade 16 Pro OLED", variant: "32GB LPDDR5X / 1TB Gen5 SSD", price: 2499, qty: 1, image: "assets/images/prod-laptop.png" },
        { productId: "prod-nx-key75", name: "Chronos 75% Hall-Effect CNC Keyboard", variant: "Magnetic Linear 42g", price: 229, qty: 1, image: "assets/images/prod-keyboard.png" }
      ]
    },
    {
      id: "NX-2026-8455",
      createdAt: "2026-12-16T19:05:00Z",
      status: "Processing",
      customer: {
        name: "Samantha Chen",
        email: "sam.chen@example.com",
        phone: "+1 (555) 910-4412",
        address: "1280 Innovation Way, Austin, TX 78701"
      },
      shippingMethod: "standard",
      paymentMethod: "qr",
      couponCode: "CYBER50",
      subtotal: 1478,
      discount: 50,
      shippingCost: 0,
      tax: 114.24,
      total: 1542.24,
      items: [
        { productId: "prod-nx-oled34", name: "AetherView 34\" Curved QD-OLED 240Hz", variant: "TrueBlack Glossy AR", price: 1099, qty: 1, image: "assets/images/prod-monitor.png" },
        { productId: "prod-nx-anc1", name: "Pulse One Titanium Lossless ANC", variant: "Obsidian Titanium", price: 379, qty: 1, image: "assets/images/prod-headphones.png" }
      ]
    },
    {
      id: "NX-2026-8492",
      createdAt: "2026-12-17T06:40:00Z",
      status: "Pending",
      customer: {
        name: "Jordan Vance",
        email: "j.vance@example.com",
        phone: "+1 (555) 602-7731",
        address: "450 Market St, Floor 12, San Francisco, CA 94105"
      },
      shippingMethod: "express",
      paymentMethod: "card",
      couponCode: "",
      subtotal: 2138,
      discount: 0,
      shippingCost: 25,
      tax: 171.04,
      total: 2334.04,
      items: [
        { productId: "prod-nx-rtx5090", name: "Vortex GeForce RTX 5090 Apex OC", variant: "Standard Gunmetal OC", price: 1999, qty: 1, image: "assets/images/prod-gpu.png" },
        { productId: "prod-nx-mouse", name: "Spectre Air 42g Magnesium Mouse", variant: "Standard PTFE Skates", price: 139, qty: 1, image: "assets/images/prod-mouse.png" }
      ]
    }
  ],
  users: [
    {
      id: "usr-admin-1",
      name: "System Administrator",
      email: "admin@nexustech.io",
      role: "admin"
    },
    {
      id: "usr-cust-1",
      name: "Alex Mercer",
      email: "alex.mercer@example.com",
      role: "customer"
    }
  ]
};
