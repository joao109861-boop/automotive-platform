import type { CountryCode, CurrencyCode } from "@automotive-platform/types";

export interface DemoVehicleCardItem {
  id: string;
  isSynthetic: true;
  title: string;
  version: string;
  year: number;
  mileageKm: number;
  amountMinor: number;
  currencyCode: CurrencyCode;
  countryCode: CountryCode;
  locationLabel: string;
  transmission: "automatic" | "manual";
  fuel: string;
  bodyStyle: "SUV" | "Sedan" | "Pickup";
  acceptsExchange: boolean;
  matchScore: number | null;
  sellerType: "dealer" | "pro" | "private";
  imagePath: string;
  imageAltPt: string;
  imageAltEs: string;
}

export const SYNTHETIC_DEMO_VEHICLES: readonly DemoVehicleCardItem[] = [
  {
    id: "demo-br-suv-01",
    isSynthetic: true,
    title: "Haval H6 GT Híbrido (Demo)",
    version: "1.5 Turbo PHEV AWD",
    year: 2024,
    mileageKm: 18400,
    amountMinor: 21490000,
    currencyCode: "BRL",
    countryCode: "BR",
    locationLabel: "Curitiba, PR · Brasil",
    transmission: "automatic",
    fuel: "Híbrido",
    bodyStyle: "SUV",
    acceptsExchange: true,
    matchScore: 94,
    sellerType: "dealer",
    imagePath: "/demo/vehicle-suv.jpg",
    imageAltPt: "SUV cinza grafite demonstrativo em estúdio escuro",
    imageAltEs: "SUV gris grafito demostrativo en estudio oscuro"
  },
  {
    id: "demo-py-pickup-02",
    isSynthetic: true,
    title: "Hilux SRX 4x4 (Demo)",
    version: "2.8 TDI Cabina Doble",
    year: 2023,
    mileageKm: 41200,
    amountMinor: 3850000,
    currencyCode: "USD",
    countryCode: "PY",
    locationLabel: "Asunción · Paraguay",
    transmission: "automatic",
    fuel: "Diesel",
    bodyStyle: "Pickup",
    acceptsExchange: true,
    matchScore: 91,
    sellerType: "pro",
    imagePath: "/demo/vehicle-pickup.jpg",
    imageAltPt: "Picape cabine dupla escura demonstrativa em estúdio",
    imageAltEs: "Pickup doble cabina oscura demostrativa en estudio"
  },
  {
    id: "demo-br-sedan-03",
    isSynthetic: true,
    title: "Corolla Altis Premium (Demo)",
    version: "2.0 Flex Direct Shift",
    year: 2022,
    mileageKm: 46800,
    amountMinor: 13890000,
    currencyCode: "BRL",
    countryCode: "BR",
    locationLabel: "São Paulo, SP · Brasil",
    transmission: "automatic",
    fuel: "Flex",
    bodyStyle: "Sedan",
    acceptsExchange: false,
    matchScore: 87,
    sellerType: "private",
    imagePath: "/demo/vehicle-sedan.jpg",
    imageAltPt: "Sedã prata grafite demonstrativo em estúdio escuro",
    imageAltEs: "Sedán plata grafito demostrativo en estudio oscuro"
  },
  {
    id: "demo-py-suv-04",
    isSynthetic: true,
    title: "Tucson Limited (Demo)",
    version: "2.0 CRDi 4WD",
    year: 2021,
    mileageKm: 62500,
    amountMinor: 185000000,
    currencyCode: "PYG",
    countryCode: "PY",
    locationLabel: "Ciudad del Este · Paraguay",
    transmission: "automatic",
    fuel: "Diesel",
    bodyStyle: "SUV",
    acceptsExchange: true,
    matchScore: 83,
    sellerType: "dealer",
    imagePath: "/demo/vehicle-suv.jpg",
    imageAltPt: "SUV cinza grafite demonstrativo em estúdio escuro",
    imageAltEs: "SUV gris grafito demostrativo en estudio oscuro"
  },
  {
    id: "demo-br-pickup-05",
    isSynthetic: true,
    title: "Ranger XLS 4x4 (Demo)",
    version: "2.0 Turbo Diesel",
    year: 2022,
    mileageKm: 54000,
    amountMinor: 17950000,
    currencyCode: "BRL",
    countryCode: "BR",
    locationLabel: "Londrina, PR · Brasil",
    transmission: "manual",
    fuel: "Diesel",
    bodyStyle: "Pickup",
    acceptsExchange: false,
    matchScore: null,
    sellerType: "pro",
    imagePath: "/demo/vehicle-pickup.jpg",
    imageAltPt: "Picape cabine dupla escura demonstrativa em estúdio",
    imageAltEs: "Pickup doble cabina oscura demostrativa en estudio"
  },
  {
    id: "demo-py-sedan-06",
    isSynthetic: true,
    title: "Civic Touring (Demo)",
    version: "1.5 Turbo CVT",
    year: 2023,
    mileageKm: 28900,
    amountMinor: 215000000,
    currencyCode: "PYG",
    countryCode: "PY",
    locationLabel: "Encarnación · Paraguay",
    transmission: "automatic",
    fuel: "Nafta",
    bodyStyle: "Sedan",
    acceptsExchange: true,
    matchScore: 89,
    sellerType: "dealer",
    imagePath: "/demo/vehicle-sedan.jpg",
    imageAltPt: "Sedã prata grafite demonstrativo em estúdio escuro",
    imageAltEs: "Sedán plata grafito demostrativo en estudio oscuro"
  }
];

export interface DemoDailySeriesPoint {
  day: string;
  impressions: number;
  contacts: number;
}

export const SYNTHETIC_DASHBOARD_SERIES: Record<"7d" | "30d" | "90d", readonly DemoDailySeriesPoint[]> =
  {
    "7d": [
      { day: "Seg", impressions: 420, contacts: 18 },
      { day: "Ter", impressions: 510, contacts: 24 },
      { day: "Qua", impressions: 480, contacts: 21 },
      { day: "Qui", impressions: 630, contacts: 31 },
      { day: "Sex", impressions: 740, contacts: 39 },
      { day: "Sáb", impressions: 820, contacts: 44 },
      { day: "Dom", impressions: 590, contacts: 27 }
    ],
    "30d": [
      { day: "Sem 1", impressions: 2400, contacts: 105 },
      { day: "Sem 2", impressions: 2850, contacts: 132 },
      { day: "Sem 3", impressions: 3120, contacts: 148 },
      { day: "Sem 4", impressions: 3490, contacts: 171 }
    ],
    "90d": [
      { day: "Mês 1", impressions: 9200, contacts: 410 },
      { day: "Mês 2", impressions: 10800, contacts: 495 },
      { day: "Mês 3", impressions: 12150, contacts: 580 }
    ]
  };
