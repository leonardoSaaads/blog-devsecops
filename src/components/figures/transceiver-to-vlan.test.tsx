// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CoherentModeExplorer } from "./coherent-mode-explorer";
import { DdmRegisterLab } from "./ddm-register-lab";
import { EthernetFrameLab } from "./ethernet-frame-lab";
import { ObjectChain } from "./object-chain";
import { PcsScramblerLab } from "./pcs-scrambler-lab";
import { PtpConditionLab } from "./ptp-condition-lab";
import { Transceiver3D } from "./transceiver-3d";

describe("From Transceiver to VLAN figures", () => {
  it("ObjectChain: shows the role of the selected object", async () => {
    const user = userEvent.setup();
    render(<ObjectChain />);
    await user.click(screen.getByTestId("chain-xcvr"));
    expect(screen.getByTestId("chain-role")).toHaveTextContent(/field-replaceable module/);
    expect(screen.getByTestId("chain-xcvr")).toHaveAttribute("aria-pressed", "true");
  });

  it("DdmRegisterLab: the aging-laser preset raises a bias warning", async () => {
    const user = userEvent.setup();
    render(<DdmRegisterLab />);
    expect(screen.getByTestId("ddm-state-bias")).toHaveTextContent("normal");
    await user.click(screen.getByTestId("ddm-preset-aging"));
    expect(screen.getByTestId("ddm-state-bias")).toHaveTextContent("high warning");
    // 3.3 V = 33 000 × 100 µV = 0x80E8 in bytes 98–99
    const bytes = within(screen.getByTestId("ddm-bytes")).getAllByRole("listitem");
    expect(bytes[2]).toHaveTextContent("80");
    expect(bytes[3]).toHaveTextContent("E8");
  });

  it("CoherentModeExplorer: switching to 1600ZR doubles the 800ZR symbol rate", async () => {
    const user = userEvent.setup();
    render(<CoherentModeExplorer />);
    await user.click(screen.getByTestId("mode-1600zr"));
    expect(screen.getByTestId("mode-baud")).toHaveTextContent("236.4 GBd");
  });

  it("PtpConditionLab: disabling the far-end laser raises LOS on the PTP", async () => {
    const user = userEvent.setup();
    render(<PtpConditionLab />);
    expect(screen.getByTestId("ptp-conditions")).toHaveTextContent("No conditions raised");
    await user.click(screen.getByTestId("ptp-tx-toggle"));
    const ids = screen.getAllByTestId("ptp-condition-id").map((node) => node.textContent);
    expect(ids).toEqual(["TX-DISABLED", "LOS"]);
    expect(screen.getByTestId("ptp-lamps")).toHaveTextContent("ETTPoper down");
  });

  it("PcsScramblerLab: one flipped line bit yields three wrong bits", async () => {
    const user = userEvent.setup();
    render(<PcsScramblerLab />);
    await user.click(screen.getByTestId("pcs-flip"));
    expect(screen.getByTestId("pcs-errors")).toHaveTextContent("3");
    await user.click(screen.getByTestId("pcs-zeros"));
    expect(screen.getByTestId("pcs-errors")).toHaveTextContent("0");
  });

  it("EthernetFrameLab: counts CRC errors and oversize frames", async () => {
    const user = userEvent.setup();
    render(<EthernetFrameLab />);
    await user.click(screen.getByTestId("frame-flip"));
    expect(screen.getByTestId("counter-crc-error")).toHaveTextContent("1");
    fireEvent.change(screen.getByTestId("frame-fill"), { target: { value: "1501" } });
    expect(screen.getByTestId("frame-size")).toHaveTextContent("1519 octets");
    await user.click(screen.getByTestId("frame-send"));
    expect(screen.getByTestId("counter-oversize")).toHaveTextContent("1");
  });

  it("Transceiver3D: the part list works without WebGL", async () => {
    const user = userEvent.setup();
    render(<Transceiver3D />);
    await user.click(screen.getByTestId("xcvr-part-lc"));
    expect(screen.getByTestId("xcvr-info")).toHaveTextContent("Duplex LC receptacle");
    expect(screen.getByTestId("xcvr-info")).toHaveTextContent("PTP");
  });
});
