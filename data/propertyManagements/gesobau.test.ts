import { describe, expect, test } from "bun:test";
import { gesobau } from "./gesobau";

const listingWithFloor = (floor: string) => `
  <h1 class="immoHero__title">Wohnung in Pankow</h1>
  <div class="immoHero__address">Musterstraße 3, 13187 Berlin</div>
  <div class="immoMainContent__table"><table>
    <tr><th>Kaltmiete:</th><td>900,00 €</td></tr>
  </table></div>
  <ul class="immoSidebar__keyfacts"><li>Etage: ${floor}</li></ul>`;

describe("gesobau floor", () => {
  test.each([
    ["EG", 0],
    ["6", 6],
    ["999", undefined],
  ])("%s", (text, expected) => {
    const flat = gesobau.extractDataFromHtml(
      listingWithFloor(text),
      "https://fixture.test/",
    );
    expect(flat.floor).toBe(expected);
  });
});
