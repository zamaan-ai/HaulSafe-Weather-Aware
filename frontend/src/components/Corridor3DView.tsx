import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { RouteOption } from "../types/routing";
import { RISK_COLORS, ROUTE_PALETTE } from "../utils/riskColors";

interface Corridor3DViewProps {
  routes: RouteOption[];
  selectedRouteId: string;
}

/**
 * Interactive Three.js 3D Route & Weather Risk Corridor Visualizer.
 * Plots all 3 routes in 3D space with checkpoint risk pillars, wind-height scaling,
 * an animated truck beacon, and OrbitControls with full WebGL cleanup.
 */
export function Corridor3DView({ routes, selectedRouteId }: Corridor3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !routes.length) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b12);
    scene.fog = new THREE.FogExp2(0x070b12, 0.012);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 400);
    camera.position.set(0, 26, 42);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 12;
    controls.maxDistance = 95;

    // Lighting
    const ambient = new THREE.AmbientLight(0x94a3b8, 0.9);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    keyLight.position.set(24, 40, 22);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x10b981, 0.7);
    rimLight.position.set(-24, 20, -18);
    scene.add(rimLight);

    // Cyber reference grid
    const grid = new THREE.GridHelper(90, 36, 0x1e293b, 0x0f172a);
    grid.position.y = -0.05;
    scene.add(grid);

    // Normalize lat/lon bounds across all 3 routes into [-26, 26] XZ plane
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    routes.forEach((r) => {
      r.geometry.forEach(([lon, lat]) => {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      });
    });

    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;
    const span = Math.max(0.01, maxLat - minLat, maxLon - minLon);
    const scale = 46 / span;

    const toWorld = (lon: number, lat: number, y = 0) =>
      new THREE.Vector3((lon - centerLon) * scale, y, -(lat - centerLat) * scale);

    const disposables: { dispose: () => void }[] = [];
    let selectedCurve: THREE.CatmullRomCurve3 | null = null;

    routes.forEach((route, idx) => {
      const isSelected = route.id === selectedRouteId;
      const pts = route.geometry.map(([lon, lat]) => toWorld(lon, lat, isSelected ? 0.35 : 0.12));
      if (pts.length < 2) return;

      const curve = new THREE.CatmullRomCurve3(pts);
      if (isSelected) selectedCurve = curve;

      const tubeGeo = new THREE.TubeGeometry(curve, Math.min(220, pts.length * 2), isSelected ? 0.28 : 0.13, 8, false);
      const colorHex = route.recommended ? "#10B981" : ROUTE_PALETTE[idx % ROUTE_PALETTE.length];
      const tubeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        emissive: new THREE.Color(colorHex),
        emissiveIntensity: isSelected ? 0.45 : 0.12,
        transparent: !isSelected,
        opacity: isSelected ? 1.0 : 0.38,
        roughness: 0.35,
      });
      disposables.push(tubeGeo, tubeMat);
      scene.add(new THREE.Mesh(tubeGeo, tubeMat));

      // Checkpoint 3D risk pillars for the selected route
      if (isSelected) {
        route.checkpoints.forEach((cp) => {
          const pillarHeight = Math.max(0.6, 0.8 + cp.risk_level * 1.9 + cp.wind_mph * 0.06);
          const geo = new THREE.CylinderGeometry(0.22, 0.32, pillarHeight, 10);
          const cpColor = new THREE.Color(RISK_COLORS[cp.risk_level]);
          const mat = new THREE.MeshStandardMaterial({
            color: cpColor,
            emissive: cpColor,
            emissiveIntensity: cp.risk_level >= 3 ? 0.65 : 0.3,
            roughness: 0.3,
          });
          disposables.push(geo, mat);

          const mesh = new THREE.Mesh(geo, mat);
          const pos = toWorld(cp.lon, cp.lat, pillarHeight / 2 + 0.2);
          mesh.position.copy(pos);
          scene.add(mesh);
        });
      }
    });

    // Animated truck beacon gliding along the selected route curve
    let beacon: THREE.Mesh | null = null;
    if (selectedCurve) {
      const bGeo = new THREE.SphereGeometry(0.65, 18, 18);
      const bMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
      });
      disposables.push(bGeo, bMat);
      beacon = new THREE.Mesh(bGeo, bMat);
      scene.add(beacon);
    }

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let progress = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const delta = clock.getDelta();
      if (beacon && selectedCurve && !prefersReducedMotion) {
        progress = (progress + delta * 0.09) % 1;
        const pos = selectedCurve.getPointAt(progress);
        beacon.position.set(pos.x, pos.y + 0.85, pos.z);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [routes, selectedRouteId]);

  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="h-full w-full" aria-label="Three.js 3D route corridor view" />
      <div className="pointer-events-none absolute bottom-5 left-5 rounded-xl border border-slate-700/80 bg-slate-950/85 px-3.5 py-2 text-[11px] text-slate-300 backdrop-blur-md">
        <span className="font-semibold text-sky-300">Three.js 3D Corridor:</span> Drag to orbit ·
        Scroll to zoom · Pillar height = Risk + Wind
      </div>
    </div>
  );
}
