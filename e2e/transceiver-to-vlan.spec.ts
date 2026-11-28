import { expect, test, type Page } from "@playwright/test";

const ARTICLE = "/blog/transceiver-to-vlan-1-xcvr-ptp-ettp";

async function figure(page: Page, id: string) {
  const locator = page.getByTestId(id);
  await locator.scrollIntoViewIfNeeded();
  return locator;
}

test.describe("From Transceiver to VLAN — Part I", () => {
  test("series navigation lists the three parts and the card shows the badge", async ({ page }) => {
    await page.goto(ARTICLE);
    const nav = page.getByTestId("series-nav");
    await expect(nav).toContainText("From Transceiver to VLAN");
    await expect(nav).toContainText("Part 1 of 3");
    await expect(nav.locator("li")).toHaveCount(3);
    await expect(nav.locator('[aria-current="page"]')).toContainText("XCVR → PTP → ETTP");
    await expect(page.getByTestId("series-next")).toContainText("Part 2 of 3");

    await page.goto("/blog");
    await expect(page.getByTestId("series-badge").first()).toContainText("Part 1 of 3");
  });

  test("object chain: selecting objects and playing a frame", async ({ page }) => {
    await page.goto(ARTICLE);
    const chain = await figure(page, "object-chain");
    await chain.getByTestId("chain-ettp").click();
    await expect(chain.getByTestId("chain-role")).toContainText("terminates the Ethernet trail");
    await chain.getByRole("button", { name: "Part III", exact: true }).click();
    await expect(chain.getByTestId("chain-fp")).toHaveAttribute("aria-pressed", "true");
    await chain.getByRole("button", { name: /play frame/i }).click();
    await expect(chain.getByTestId("chain-fd")).toHaveAttribute("aria-pressed", "true", {
      timeout: 10_000,
    });
  });

  test("DDM registers: presets change bytes and threshold states", async ({ page }) => {
    await page.goto(ARTICLE);
    const lab = await figure(page, "ddm-lab");
    await expect(lab.getByTestId("ddm-state-rxPower")).toHaveText("normal");
    await lab.getByTestId("ddm-preset-dirty").click();
    await expect(lab.getByTestId("ddm-state-rxPower")).toHaveText("low warning");
    await lab.getByTestId("ddm-preset-hot").click();
    await expect(lab.getByTestId("ddm-state-temperature")).toHaveText("high warning");
    // 72.5 °C × 256 = 18 560 = 0x4880
    await expect(lab.getByTestId("ddm-bytes").locator("li").nth(0)).toContainText("48");
    await expect(lab.getByTestId("ddm-bytes").locator("li").nth(1)).toContainText("80");
  });

  test("coherent modes: 800ZR symbol rate and slot", async ({ page }) => {
    await page.goto(ARTICLE);
    const explorer = await figure(page, "coherent-explorer");
    await expect(explorer.getByTestId("mode-baud")).toHaveText("59.844 GBd");
    await expect(explorer.getByTestId("mode-slot")).toContainText("75 GHz");
    await explorer.getByTestId("mode-800zr").click();
    await expect(explorer.getByTestId("mode-baud")).toHaveText("118.2 GBd");
    await expect(explorer.getByTestId("mode-slot")).toContainText("137.5 GHz");
  });

  test("PTP lab: loss walks from clean to errored frames, hi_ber and LOS", async ({ page }) => {
    await page.goto(ARTICLE);
    const lab = await figure(page, "ptp-lab");
    await expect(lab.getByTestId("ptp-conditions")).toContainText("No conditions raised");
    const extra = lab.getByTestId("ptp-extra-loss");
    // Default budget: −7 dBm at the receiver, sensitivity −14.4 dBm.
    await extra.fill("10");
    await expect(lab.getByTestId("ptp-conditions")).toContainText("ERRORED-FRAMES");
    await extra.fill("11.5");
    await expect(lab.getByTestId("ptp-conditions")).toContainText("HI-BER");
    await expect(lab.getByTestId("ptp-lamps")).toContainText("ETTPoper down");
    await extra.fill("30");
    await expect(lab.getByTestId("ptp-conditions")).toContainText("LOS");
    await expect(lab.getByTestId("ptp-lamps")).toContainText("PTPoper down");

    await extra.fill("0");
    await lab.getByTestId("ptp-kind-coherent").click();
    await lab.getByTestId("ptp-osnr").fill("19");
    await expect(lab.getByTestId("ptp-conditions")).toContainText("PRE-FEC-SF");
    await lab.getByTestId("ptp-tx-toggle").click();
    await expect(lab.getByTestId("ptp-rx")).toHaveText("no light");
  });

  test("PCS lab: one line error becomes three after the descrambler", async ({ page }) => {
    await page.goto(ARTICLE);
    const lab = await figure(page, "pcs-lab");
    await lab.getByTestId("pcs-flip").click();
    await expect(lab.getByTestId("pcs-flipped")).toHaveText("1");
    await expect(lab.getByTestId("pcs-errors")).toHaveText("3");
    await expect(lab.getByTestId("pcs-received")).not.toHaveText("Hello, ETTP! 64B/66B ok");
    // Clicking a bit directly on the line row also flips it.
    await lab.locator('svg [data-block="0"] rect[data-bit="40"]').click();
    await expect(lab.getByTestId("pcs-flipped")).toHaveText("2");
  });

  test("eye diagram: NRZ opens wider than PAM4 for the same noise", async ({ page }) => {
    await page.goto(ARTICLE);
    const lab = await figure(page, "eye-lab");
    await lab.getByTestId("eye-sigma").fill("0.1");
    await expect(lab.getByTestId("eye-opening")).toHaveText("10 %");
    await lab.getByTestId("eye-nrz").click();
    await expect(lab.getByTestId("eye-opening")).toHaveText("70 %");
  });

  test("frame lab: intact frames pass, flipped bits and jumbo frames are counted", async ({
    page,
  }) => {
    await page.goto(ARTICLE);
    const lab = await figure(page, "frame-lab");
    await expect(lab.getByTestId("frame-size")).toHaveText("64 octets");
    await lab.getByTestId("frame-send").click();
    await expect(lab.getByTestId("counter-accepted")).toHaveText("1");
    await lab.getByTestId("frame-flip").click();
    await expect(lab.getByTestId("counter-crc-error")).toHaveText("1");
    await lab.getByTestId("frame-fill").fill("1600");
    await lab.getByTestId("frame-send").click();
    await expect(lab.getByTestId("counter-oversize")).toHaveText("1");
    await lab.getByTestId("frame-max").selectOption("2000");
    await lab.getByTestId("frame-send").click();
    await expect(lab.getByTestId("counter-accepted")).toHaveText("2");
  });

  test("3D models render in WebGL and respond to their controls", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(ARTICLE);

    const xcvr = await figure(page, "transceiver-3d");
    await expect(xcvr.locator("canvas")).toBeVisible({ timeout: 15_000 });
    await expect(xcvr).not.toContainText("loading 3D model");
    await xcvr.getByTestId("xcvr-part-itla").click();
    await expect(xcvr.getByTestId("xcvr-info")).toContainText("Tunable laser");
    await xcvr.getByTestId("xcvr-trace").click();
    await expect(xcvr.getByTestId("xcvr-explode")).toHaveValue("0");

    const field = await figure(page, "field-3d");
    await expect(field.locator("canvas")).toBeVisible({ timeout: 15_000 });
    await field.getByTestId("field-view-end").click();
    await field.getByTestId("field-16QAM").click();
    await expect(field.getByTestId("field-16QAM")).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);
  });
});
