/* =====================================================================
   THE DETAILED MODEL ON SCREEN — orbit, pose, shaded or blueprint
   =====================================================================
   mountDetailViewer() shows the model detail-model.js builds from the
   sized geometry: shaded, or drawn in blueprint lines by line-render.js.
   It draws only when something changes (a turn of the view, a new
   design, a new pose), so an idle panel costs nothing.
   ===================================================================== */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildDetailModel } from "./detail-model.js";
import { createLineRenderer, BLUEPRINT_COLORS } from "./line-render.js";

export function mountDetailViewer({ canvas, geo, design, tiltDeg = 0, mode = "shaded", dark = false, onHover = null }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  /* drawn at twice the screen's pixels at least: the blueprint lines are one drawing pixel wide, so on a
     1x screen they come out half a pixel, smoothed, and a blade a few pixels wide keeps its outline */
  renderer.setPixelRatio(Math.max(2, Math.min(3, window.devicePixelRatio || 1)));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a96a8, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(6, 10, 4); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({ color: 0xdde3ea, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.002; ground.userData.ground = true; scene.add(ground);
  const grid = new THREE.GridHelper(1, 1, 0x9aa7b8, 0xc3ccd8); grid.userData.ground = true; scene.add(grid);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false; controls.screenSpacePanning = true;
  const LR = createLineRenderer(renderer, { lineW: 1.0 });
  let model = null, cur = { geo, design, tiltDeg, mode, dark }, raf = 0, disposed = false, fitted = 0;

  /* Frame the model: the camera on a fixed bearing, as close as lets every corner of the model's box sit
     inside 96 % of the view across and up. */
  const VIEW_DIR = new THREE.Vector3(1, 0.62, -1.12).normalize();
  const fit = () => {
    const box = new THREE.Box3().setFromObject(model.group), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const R = Math.max(s.x, s.z, s.y) * 0.62; fitted = R;
    const ring = Math.max(s.x, s.z) * 0.62;
    ground.scale.setScalar(ring); grid.scale.setScalar(2 * ring);
    grid.geometry.dispose(); grid.geometry = new THREE.GridHelper(1, Math.max(4, Math.round(2 * ring)), 0x9aa7b8, 0xc3ccd8).geometry;
    controls.target.copy(c);
    const fwd = VIEW_DIR.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
    const tv = Math.tan((camera.fov * Math.PI) / 360) * 0.96, th = tv * camera.aspect;
    let d = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const q = new THREE.Vector3(x, y, z).sub(c), along = q.dot(VIEW_DIR);         // toward the camera
      d = Math.max(d, along + Math.abs(q.dot(right)) / th, along + Math.abs(q.dot(up)) / tv);
    }
    camera.position.copy(c).addScaledVector(VIEW_DIR, d);
    camera.near = Math.max(0.05, d / 60); camera.far = d * 20; camera.updateProjectionMatrix();
    controls.update();
  };
  const rebuild = (refit) => {
    if (model) { scene.remove(model.group); for (const m of model.group.children) m.geometry.dispose(); }
    model = buildDetailModel(cur.geo, cur.design, { tiltDeg: cur.tiltDeg, materials: model?.materials });
    scene.add(model.group);
    /* refit when asked, or when a new design is a tenth larger or smaller than the view was framed for */
    const s = new THREE.Box3().setFromObject(model.group).getSize(new THREE.Vector3()), R = Math.max(s.x, s.z, s.y) * 0.62;
    if (refit || !(fitted > 0) || Math.abs(R / fitted - 1) > 0.1) fit();
    draw();
  };
  const paint = () => {
    raf = 0; if (disposed) return;
    const bp = cur.mode === "blueprint";
    ground.visible = grid.visible = !bp;
    if (bp) {
      renderer.setClearColor(BLUEPRINT_COLORS.paper, 1); renderer.clear();
      renderer.toneMapping = THREE.NoToneMapping;
      LR.render(scene, camera, { lapTol: 0.03 });
    } else {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      scene.background = new THREE.Color(cur.dark ? 0x141a22 : 0xf2f5f9);
      renderer.render(scene, camera);
    }
  };
  const draw = () => { if (!raf && !disposed) raf = requestAnimationFrame(paint); };
  const resize = () => {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 400;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
  };
  controls.addEventListener("change", draw);

  /* the part under the pointer */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const onMove = (e) => {
    if (!onHover || !model) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(model.group.children, false)[0];
    const P = hit ? model.parts.find((q) => q.id === hit.object.userData.partId) : null;
    onHover(P ? { name: P.name, kind: P.kind, radius: P.radius, blades: P.blades } : null, e.clientX, e.clientY);
  };
  const onLeave = () => onHover?.(null);
  canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerleave", onLeave);

  resize(); rebuild(true);
  return {
    setDesign(geo2, design2) { const refit = !model; cur = { ...cur, geo: geo2, design: design2 }; rebuild(refit); },
    setTilt(t) { if (t !== cur.tiltDeg) { cur = { ...cur, tiltDeg: t }; rebuild(false); } },
    setMode(m) { cur = { ...cur, mode: m }; draw(); },
    setDark(d) { cur = { ...cur, dark: d }; draw(); },
    resetView() { fit(); draw(); },
    resize,
    snapshot() { paint(); return canvas.toDataURL("image/png"); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", onLeave);
      controls.dispose(); LR.dispose(); env.dispose(); pmrem.dispose();
      if (model) for (const m of model.group.children) m.geometry.dispose();
      for (const m of Object.values(model?.materials ?? {})) m.dispose?.();
      ground.geometry.dispose(); ground.material.dispose(); grid.geometry.dispose();
      renderer.dispose(); renderer.forceContextLoss?.();
    },
  };
}
