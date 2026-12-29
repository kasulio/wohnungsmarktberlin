import type { ScrapedFlat } from "~/data/schemas";

type ExpectedFlat = {
  slug: string;
} & Pick<
  ScrapedFlat,
  | "title"
  | "coldRentPrice"
  | "warmRentPrice"
  | "roomCount"
  | "usableArea"
  | "addressText"
  | "floor"
  | "imageUrl"
>;

export const expectedMissingRoomsArea: Record<string, ExpectedFlat> = {
  "berlinovo--missing-rooms-area.html": {
    slug: "berlinovo",
    title: "Stellplatz P.01.05",
    coldRentPrice: 120,
    warmRentPrice: 150,
    roomCount: null,
    usableArea: null,
    addressText: "Musterstraße 1, 12345 Berlin",
    floor: 0,
    imageUrl: "https://www.berlinovo.de/sites/default/files/example.jpg",
  },
  "degewo--missing-rooms-area.html": {
    slug: "degewo",
    title: "Gewerbeeinheit in Mitte",
    coldRentPrice: 500,
    warmRentPrice: 650,
    roomCount: null,
    usableArea: null,
    addressText: "Teststraße 10, 10115 Berlin",
    imageUrl: "https://www.degewo.de/fileadmin/example.jpg",
  },
  "deuwo--missing-rooms-area.html": {
    slug: "deuwo",
    title: "Gewerbefläche im Erdgeschoss",
    coldRentPrice: 800,
    warmRentPrice: 950,
    roomCount: null,
    usableArea: null,
    addressText: "Testweg 5",
    floor: 0,
    imageUrl: "https://cdn.expose.vonovia.de/test.jpg?width=538&crop=3:2",
  },
  "gewobag--missing-rooms-area.html": {
    slug: "gewobag",
    title: "Stellplatz in Spandau",
    coldRentPrice: 80,
    warmRentPrice: 95,
    roomCount: null,
    usableArea: null,
    addressText: "Testplatz 3, 13599 Berlin",
    floor: 0,
    imageUrl: "https://www.gewobag.de/wp-content/uploads/test.jpg",
  },
  "howoge--missing-rooms-area.html": {
    slug: "howoge",
    title: "Stellplatz (kein WBS)",
    coldRentPrice: 45,
    warmRentPrice: 60,
    roomCount: null,
    usableArea: null,
    addressText: "Musterallee 12, 13587 Berlin",
  },
  "stadtundland--missing-rooms-area.html": {
    slug: "stadtundland",
    title: "Stellplatz Tiefgarage",
    coldRentPrice: 75,
    warmRentPrice: 90,
    roomCount: null,
    usableArea: null,
    addressText: "Sterndamm 80, 12487 Berlin",
  },
  "gesobau--missing-rooms-area.html": {
    slug: "gesobau",
    title: "Stellplatz in Pankow",
    coldRentPrice: 60,
    warmRentPrice: 75,
    roomCount: null,
    usableArea: null,
    addressText: "Musterstraße 3, 13187 Berlin",
    floor: 0,
    imageUrl:
      "https://www.gesobau.de/fileadmin/_processed_/0/0/csm_example.jpg",
  },
  "wbm--missing-rooms-area.html": {
    slug: "wbm",
    title: "Stellplatz in Friedrichshain",
    coldRentPrice: 85,
    warmRentPrice: 100,
    roomCount: null,
    usableArea: null,
    addressText: "Musterstraße 7, 10243 Berlin",
    floor: 0,
    imageUrl:
      "https://www.wbm.de/fileadmin/user_upload/tx_openimmo/connection-3/images/77800-8ef8ba3e31ed9d7e4acf32bbdd670cf6.jpg",
  },
  "vonovia--missing-rooms-area.html": {
    slug: "vonovia",
    title: "Stellplatz in Mariendorf",
    coldRentPrice: 90,
    warmRentPrice: undefined,
    roomCount: null,
    usableArea: null,
    addressText: "Rixdorfer Str. 68",
    imageUrl: "https://cdn.expose.vonovia.de/test.jpg?width=538&crop=3:2",
  },
};

export const expectedValues: Record<string, ExpectedFlat> = {
  "berlinovo--standard-listing.html": {
    slug: "berlinovo",
    title: "Großzügige 3-Zimmerwohnung in der Semmelweisstraße 19, 2. OG re",
    coldRentPrice: 763,
    warmRentPrice: 928,
    roomCount: 3,
    usableArea: 75,
    addressText: "Semmelweisstraße 19, 12524 Berlin",
    floor: 2,
    imageUrl:
      "https://www.berlinovo.de/sites/default/files/styles/object_details_main/public/images/wohnungen/berlinovo_0155e807-fd3a-4804-b34b-17b96babfd89.jpg?itok=VBKmrwwT",
  },
  "degewo--standard-listing.html": {
    slug: "degewo",
    title: "1-Zimmerwohnung in Köpenick - Nachmieter gesucht!",
    coldRentPrice: 819.36,
    warmRentPrice: 946.35,
    roomCount: 1,
    usableArea: 45.52,
    addressText: "Zur Nachtheide 4, 12557 Berlin",
    floor: 5,
    imageUrl:
      "https://www.degewo.de/fileadmin/user_upload/tx_openimmo/_processed_/0/d/csm_630-degewo_dd5aa8dc-4c64-4dc4-9e5b-14fe31b7ad5f_617bf5ceaf.jpg",
  },
  "deuwo--standard-listing.html": {
    slug: "deuwo",
    title: "Exklusive Neubauwohnung mit hochwertiger Ausstattung!",
    coldRentPrice: 1479.67,
    warmRentPrice: 1779.35,
    roomCount: 3,
    usableArea: 74.92,
    addressText: "Hildegardstr. 5A, 10715 Berlin",
    floor: 1,
    imageUrl:
      "https://cdn.expose.vonovia.de/VNA-b6260a24-51cf-48d8-9ccd-8c6912a01306.jpg?width=538&crop=3:2",
  },
  "gewobag--standard-listing.html": {
    slug: "gewobag",
    title:
      "Neubauwohnung an der Waaterkant mit Fußbodenheizung und Balkon / WBS 220",
    coldRentPrice: 1008.67,
    warmRentPrice: 1447.23,
    roomCount: 4,
    usableArea: 87.71,
    addressText: "Daumstr. 64, 13599 Berlin",
    floor: 2,
    imageUrl:
      "https://www.gewobag.de/wp-content/uploads/gewo-immo-media/0100-01036-0802-0347/gewobag_2cecb50f-2aff-4284-93b8-263d68327c2d.jpg",
  },
  "howoge--standard-listing.html": {
    slug: "howoge",
    title: "3-Zimmer-Wohnung (WBS 100-140)",
    coldRentPrice: 511,
    warmRentPrice: 803,
    roomCount: 3,
    usableArea: 73,
    addressText: "Streitstraße 5, 13587 Berlin",
    floor: 3,
    imageUrl:
      "https://www.howoge.de/fileadmin/_processed_/6/d/xcsm_3de75f489497a4d71e748f9225a4b828_3798beaef2.webp.pagespeed.ic.StVjtmNdIC.webp",
  },
  "stadtundland--standard-listing.html": {
    slug: "stadtundland",
    title: "3 Zimmer / 80,26 m² – Zweitvermietung im Neubau",
    coldRentPrice: 1386.97,
    warmRentPrice: 1613.97,
    roomCount: 3,
    usableArea: 80.26,
    addressText: "Sterndamm 80, 12487 Berlin",
    floor: 3,
    imageUrl:
      "https://d2396ha8oiavw0.cloudfront.net/wohnungshelden/stadt_und_land_Bildimport1-2024-06-07_STADTUNDLAND_1001_WE_5127_GE_03_MO_00044_IMG_5902.JPG.jpg",
  },
  "gesobau--standard-listing.html": {
    slug: "gesobau",
    title: "Eleganz und Raffinesse – Erstklassiges Wohnen",
    coldRentPrice: 1018.56,
    warmRentPrice: 1266.83,
    roomCount: 2,
    usableArea: 63.66,
    addressText: "Martin-Riesenburger-Straße 46, 12627 Berlin",
    floor: 0,
    imageUrl:
      "https://www.gesobau.de/fileadmin/_processed_/3/1/csm_20260827_094339_ce2ef0cb86.jpg",
  },
  "wbm--standard-listing.html": {
    slug: "wbm",
    title: "2-Zimmer-Wohnung in Friedrichshain",
    coldRentPrice: 1195.39,
    warmRentPrice: 1412.39,
    roomCount: 2,
    usableArea: 65.56,
    addressText: "Strausberger Strasse 37, 10243 Berlin",
    floor: 0,
    imageUrl:
      "https://www.wbm.de/fileadmin/user_upload/tx_openimmo/connection-3/images/77800-8ef8ba3e31ed9d7e4acf32bbdd670cf6.jpg",
  },
  "vonovia--standard-listing.html": {
    slug: "vonovia",
    title:
      "Lichtdurchflutetes Dachgeschoss: Moderne 2-Zimmer-Wohnung mit zwei Balkonen in Mariendorf",
    coldRentPrice: 1162.41,
    warmRentPrice: 1347.41,
    roomCount: 2,
    usableArea: 56.56,
    addressText: "Rixdorfer Str. 68, 12109 Berlin",
    imageUrl:
      "https://cdn.expose.vonovia.de/VNA-7939dea1-d555-414f-86d0-caaa084fa7e8.jpg?width=538&crop=3:2",
  },
};
