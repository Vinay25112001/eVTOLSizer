/* =====================================================================
   THE BLUEPRINT RENDER — the detailed model drawn into the sheet
   =====================================================================
   sheetFor() builds the detailed model, reads every vertex it built (in
   the pose drawn) and lays out the sheet from them, so the overall
   dimensions end exactly where the drawing ends. It needs no screen, so a
   gate can run it in Node. renderBlueprint() then draws the four views,
   each camera framed to its rectangle on the sheet at the sheet's scale,
   and returns the sheet as one SVG (the views as an image under the
   dimension lines and labels) and as a PNG.
   ===================================================================== */
import * as THREE from "three";
import { buildDetailModel } from "./detail-model.js";
import { createLineRenderer } from "./line-render.js";
import { buildSheet, sheetDocument, SHEET } from "../../engine/blueprint-sheet.js";
import { detailDesign } from "../../engine/detail-design.js";

/* Every vertex of the model, in geometry axes. */
export function modelPoints(model) {
  const out = [], v = new THREE.Vector3();
  model.group.updateMatrixWorld(true);
  for (const m of model.group.children) {
    const pos = m.geometry?.attributes?.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      out.push([model.cx - v.x, v.z, v.y + model.zG]);
    }
  }
  return out;
}

export function sheetFor(p, SR, geo, { layoutKey, tiltDeg = 90, materials = null } = {}) {
  const design = detailDesign(p, SR, geo);
  const model = buildDetailModel(geo, design, { tiltDeg, materials: materials ?? {} });
  const points = modelPoints(model);
  const sheet = buildSheet(geo, design, { points, layoutKey: layoutKey ?? p?.configType, tiltDeg });
  return { design, model, points, sheet };
}

export function disposeModel(model) {
  for (const m of model?.group?.children ?? []) m.geometry?.dispose?.();
}

export function renderBlueprint(p, SR, geo, { layoutKey, tiltDeg = 90, pxPerMm = 6, lineW = 1.0 } = {}) {
  const { design, model, sheet } = sheetFor(p, SR, geo, { layoutKey, tiltDeg });
  const Wpx = Math.round(SHEET.w * pxPerMm), Hpx = Math.round(SHEET.h * pxPerMm);
  const canvas = document.createElement("canvas");
  canvas.width = Wpx; canvas.height = Hpx;
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
  try {
    R.setPixelRatio(1); R.setSize(Wpx, Hpx, false);
    R.autoClear = false; R.setClearColor(0xffffff, 0); R.clear();
    const LR = createLineRenderer(R, { lineW });
    const scene = new THREE.Scene(); scene.add(model.group);
    const box = new THREE.Box3().setFromObject(model.group), centre = box.getCenter(new THREE.Vector3());
    for (const name of ["top", "front", "side", "iso"]) {
      const V = sheet.views[name], b = V.basis, Rr = V.rect;
      const halfW = Rr.w / 2 / V.k, halfH = Rr.h / 2 / V.k;
      const sC = V.sc + (Rr.x + Rr.w / 2 - V.cxm) / V.k, tC = V.tc - (Rr.y + Rr.h / 2 - V.cym) / V.k;
      const f = new THREE.Vector3(...b.f), r = new THREE.Vector3(...b.r), u = new THREE.Vector3(...b.u);
      const target = r.clone().multiplyScalar(sC).addScaledVector(u, tC).addScaledVector(f, centre.dot(f));
      const span = box.getSize(new THREE.Vector3()).length();
      const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.05, 2 * span + 10);
      cam.position.copy(target).addScaledVector(f, -(span + 5)); cam.up.copy(u); cam.lookAt(target); cam.updateProjectionMatrix();
      const vp = { x: Rr.x * pxPerMm, y: Hpx - (Rr.y + Rr.h) * pxPerMm, w: Rr.w * pxPerMm, h: Rr.h * pxPerMm };
      LR.render(scene, cam, { viewport: vp, transparentBg: true, lapTol: 0.02 + 1.5 / V.k / pxPerMm });
    }
    const png = canvas.toDataURL("image/png");
    LR.dispose();
    const svg = sheetDocument(sheet, png, { pxW: Wpx });
    return { sheet, design, svg, png, size: [Wpx, Hpx] };
  } finally {
    disposeModel(model); R.dispose(); R.forceContextLoss?.();
  }
}

/* The sheet flattened to one PNG (for a download): the SVG drawn onto a canvas. */
export function sheetPng(svg, [w, h]) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#fbfcfe"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); resolve(c.toDataURL("image/png")); };
    img.onerror = reject;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}
