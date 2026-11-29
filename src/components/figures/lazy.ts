import dynamic from "next/dynamic";

/*
 * Code-split interactive figures: each article downloads only the JavaScript for the
 * figures it uses. Server rendering still happens (the HTML arrives complete); only
 * hydration waits for the matching chunk.
 */
export const ConstellationViewer = dynamic(() =>
  import("./constellation-viewer").then((m) => m.ConstellationViewer),
);
export const DwdmGridCalculator = dynamic(() =>
  import("./dwdm-grid-calculator").then((m) => m.DwdmGridCalculator),
);
export const Fiber3D = dynamic(() => import("./fiber-3d").then((m) => m.Fiber3D));
export const FiberBandsChart = dynamic(() =>
  import("./fiber-bands-chart").then((m) => m.FiberBandsChart),
);
export const FilesystemExplorer = dynamic(() =>
  import("./filesystem-explorer").then((m) => m.FilesystemExplorer),
);
export const FlowDiagram = dynamic(() => import("./flow-diagram").then((m) => m.FlowDiagram));
export const OsnrCalculator = dynamic(() =>
  import("./osnr-calculator").then((m) => m.OsnrCalculator),
);
export const OtnHierarchy = dynamic(() => import("./otn-hierarchy").then((m) => m.OtnHierarchy));
export const PermissionLab = dynamic(() => import("./permission-lab").then((m) => m.PermissionLab));
export const QBerCalculator = dynamic(() =>
  import("./q-ber-calculator").then((m) => m.QBerCalculator),
);
export const SignalSimulator = dynamic(() =>
  import("./signal-simulator").then((m) => m.SignalSimulator),
);

// "From Transceiver to VLAN" series
export const CoherentModeExplorer = dynamic(() =>
  import("./coherent-mode-explorer").then((m) => m.CoherentModeExplorer),
);
export const DdmRegisterLab = dynamic(() =>
  import("./ddm-register-lab").then((m) => m.DdmRegisterLab),
);
export const DualPolField3D = dynamic(() =>
  import("./dual-pol-field-3d").then((m) => m.DualPolField3D),
);
export const EthernetFrameLab = dynamic(() =>
  import("./ethernet-frame-lab").then((m) => m.EthernetFrameLab),
);
export const EyeDiagramLab = dynamic(() =>
  import("./eye-diagram-lab").then((m) => m.EyeDiagramLab),
);
export const ObjectChain = dynamic(() => import("./object-chain").then((m) => m.ObjectChain));
export const PcsScramblerLab = dynamic(() =>
  import("./pcs-scrambler-lab").then((m) => m.PcsScramblerLab),
);
export const PtpConditionLab = dynamic(() =>
  import("./ptp-condition-lab").then((m) => m.PtpConditionLab),
);
export const Transceiver3D = dynamic(() => import("./transceiver-3d").then((m) => m.Transceiver3D));
