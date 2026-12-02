import { describe, expect, test } from "bun:test";
import { extractUrlsFromApartmentsJson } from "./berlinovo";

describe("berlinovo extractUrlsFromApartmentsJson", () => {
  test("extracts Berlin listing URLs and filters out non-Berlin regions", () => {
    const urls = extractUrlsFromApartmentsJson([
      {
        url: "/wohnung-id/3038-2011-246",
        filter_territorial_entity: "Berlin (Bezirk Marzahn-Hellersdorf)",
      },
      {
        url: "https://www.berlinovo.de/wohnung-id/3015-2068-51",
        filter_territorial_entity: "Berlin",
      },
      {
        url: "/wohnung-id/9999-0001-1",
        filter_territorial_entity: "Brandenburg (Potsdam)",
      },
      {
        url: "/wohnung-id/9999-0002-1",
      },
    ]);

    expect(urls).toEqual([
      "https://www.berlinovo.de/wohnung-id/3038-2011-246",
      "https://www.berlinovo.de/wohnung-id/3015-2068-51",
    ]);
  });

  test("rejects malformed payloads via Zod", () => {
    expect(() => extractUrlsFromApartmentsJson({ not: "an array" })).toThrow();
  });
});
