import { parse, type HTMLElement } from "node-html-parser";
import { z } from "zod";
import { type PropertyManagement, type ScrapedFlat } from "../schemas";
import { fetchJson } from "~/lib/http";
import { parseNumberString } from "~/lib/parser";
import { propertyManagementConfigs } from "./configs";

const BASE_URL = "https://www.berlinovo.de";
const APARTMENTS_JSON_URL = `${BASE_URL}/de/json/apartments`;

const berlinovoApartmentItemSchema = z.object({
  url: z.string().min(1),
  filter_territorial_entity: z.string().optional(),
});

const berlinovoApartmentsResponseSchema = z.array(berlinovoApartmentItemSchema);

export const berlinovo = {
  ...propertyManagementConfigs.berlinovo,
  extractUrls,
  extractDataFromHtml,
} as const satisfies PropertyManagement;

// Helper function to extract text from a label and its next sibling
const extractLabelValue = (
  root: HTMLElement,
  labelText: string,
  selector = ".field__label",
): string => {
  return (
    Array.from(root.querySelectorAll(selector))
      .find((el) =>
        el.text.trim().toLowerCase().includes(labelText.toLowerCase()),
      )
      ?.nextElementSibling?.text.trim() ?? ""
  );
};

// Helper function to extract and parse a number from a label
const extractNumber = (
  root: HTMLElement,
  labelText: string,
  selector = ".field__label",
): number | undefined => {
  const text = extractLabelValue(root, labelText, selector);
  return parseNumberString(text);
};

function extractAddress(root: HTMLElement): string {
  const structured = root.querySelector(".address");
  if (!structured) return extractLabelValue(root, "adresse");
  const part = (selector: string) =>
    structured.querySelector(selector)?.text.trim() ?? "";
  const city = [part(".postal-code"), part(".locality")]
    .filter(Boolean)
    .join(" ");
  return [part(".address-line1"), city].filter(Boolean).join(", ");
}

function extractDataFromHtml(html: string, href: string): ScrapedFlat {
  const root = parse(html);

  // Extract basic information
  const title = root.querySelector(".field--name-title")?.text.trim() ?? "";

  // Extract pricing information
  const warmRent = extractNumber(root, "warmmiete");
  const coldRent = extractNumber(root, "kaltmiete");

  // Extract property details
  const area = extractNumber(root, "wohnfläche");
  const rooms = extractNumber(root, "zimmer");
  const floor = extractNumber(root, "etage");
  const address = extractAddress(root);

  // Extract images
  const images = Array.from(
    root.querySelectorAll(".field--name-field-images img"),
  )
    .map((img) => img.getAttribute("src"))
    .filter((src): src is string => {
      if (!src) return false;
      if (src.includes("logo") || src.includes("icon")) return false;
      return src.startsWith("http") || src.startsWith("/");
    })
    .map((src) => (src.startsWith("http") ? src : `${BASE_URL}${src}`));

  if (!title) {
    throw new Error(`Title not found for flat ${href}`);
  }

  return {
    title,
    coldRentPrice: coldRent,
    warmRentPrice: warmRent,
    url: href,
    addressText: address,
    usableArea: area,
    roomCount: rooms,
    floor,
    imageUrl: images[0] ?? undefined,
  };
}

export function extractUrlsFromApartmentsJson(raw: unknown): string[] {
  const items = berlinovoApartmentsResponseSchema.parse(raw);

  return items
    .filter((item) =>
      (item.filter_territorial_entity ?? "").toLowerCase().includes("berlin"),
    )
    .map((item) => {
      if (item.url.startsWith("http")) return item.url;
      return `${BASE_URL}${item.url.startsWith("/") ? "" : "/"}${item.url}`;
    });
}

async function extractUrls() {
  const data = await fetchJson(APARTMENTS_JSON_URL);
  return extractUrlsFromApartmentsJson(data);
}
