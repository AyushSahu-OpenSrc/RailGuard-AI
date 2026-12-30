import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

function canUseWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")),
    );
  } catch {
    return false;
  }
}

export function LandingRailPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(() => !canUseWebGL());

  useEffect(() => {
    if (fallback || !ref.current) return;
    const el = ref.current;
    const w = el.clientWidth || 380;
    const h = 240;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setFallback(true);
      return;
    }

    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xf4f8ff, 1);
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(3.4, 2.0, 3.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.1;
    controls.minDistance = 2.6;
    controls.maxDistance = 7.5;

    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const key = new THREE.DirectionalLight(0xdbeafe, 1.2);
    key.position.set(4, 7, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xddd6fe, 0.7);
    fill.position.set(-4, 3, -3);
    scene.add(fill);

    const grid = new THREE.GridHelper(8, 10, 0xbfdbfe, 0xe2e8f0);
    grid.position.y = -0.82;
    scene.add(grid);

    const shape = new THREE.Shape();
    shape.moveTo(-0.72, -0.78);
    shape.lineTo(0.72, -0.78);
    shape.lineTo(0.72, -0.6);
    shape.lineTo(0.14, -0.45);
    shape.lineTo(0.12, 0.42);
    shape.lineTo(0.42, 0.56);
    shape.lineTo(0.38, 0.88);
    shape.lineTo(-0.38, 0.88);
    shape.lineTo(-0.42, 0.56);
    shape.lineTo(-0.12, 0.42);
    shape.lineTo(-0.14, -0.45);
    shape.lineTo(-0.72, -0.6);
    shape.closePath();

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: 3.8,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
      bevelSegments: 2,
    });
    geom.center();

    const railMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.45,
      roughness: 0.28,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const rail = new THREE.Mesh(geom, railMat);
    rail.rotation.y = Math.PI / 2;
    scene.add(rail);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geom, 20),
      new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.48 }),
    );
    edges.rotation.y = Math.PI / 2;
    scene.add(edges);

    const weld = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 1.72, 1.54),
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        metalness: 0.2,
        roughness: 0.4,
        transparent: true,
        opacity: 0.28,
      }),
    );
    scene.add(weld);

    const flaw = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x2563eb,
        emissiveIntensity: 0.28,
        transparent: true,
        opacity: 0.9,
      }),
    );
    flaw.position.set(0, 0.22, 0);
    flaw.renderOrder = 10;
    scene.add(flaw);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      controls.dispose();
      renderer.dispose();
    };
  }, [fallback]);

  if (fallback) {
    return (
      <div className="flex h-60 items-center justify-center rounded-xl bg-rg-canvas">
        <svg viewBox="0 0 260 180" className="h-44" role="img" aria-label="2D rail preview">
          <path
            d="M80 156 H180 V142 L145 130 V62 L166 50 V30 H94 V50 L115 62 V130 L80 142 Z"
            fill="#cbd5e1"
            stroke="#64748b"
            strokeWidth="2"
          />
          <rect
            x="72"
            y="24"
            width="116"
            height="138"
            rx="6"
            fill="#ddd6fe"
            fillOpacity="0.35"
            stroke="#7c3aed"
            strokeDasharray="4 3"
          />
          <circle cx="130" cy="86" r="16" fill="#2563eb" fillOpacity="0.85" />
        </svg>
      </div>
    );
  }

  return <div ref={ref} className="h-60 w-full overflow-hidden rounded-xl bg-rg-canvas" />;
}
export default LandingRailPreview;
