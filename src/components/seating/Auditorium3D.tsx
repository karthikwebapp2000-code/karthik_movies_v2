import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { SeatItem } from "./SeatGrid2D";

interface SeatMetrics {
  seatCode: string;
  distanceMeters: number;
  viewingAngleDeg: number;
  zoneLabel: "Sweet Spot" | "Front Row (Steep)" | "Back Tier" | "Side Angle";
}

function computeSeatViewMetrics(
  seat: SeatItem,
  rowsCount: number,
  colsCount: number
): SeatMetrics {
  const seatSpacingX = 0.72;
  const rowSpacingZ = 1.05;
  const screenZ = -4.2;

  const x = (seat.grid_col - (colsCount - 1) / 2) * seatSpacingX;
  const z = seat.grid_row * rowSpacingZ;
  const dz = z - screenZ;
  const distanceMeters = Math.sqrt(x * x + dz * dz);

  const screenWidth = Math.max(colsCount * seatSpacingX * 0.92, 9.5);
  const viewingAngleDeg = Math.round(
    (2 * Math.atan(screenWidth / (2 * Math.max(distanceMeters, 1))) * 180) / Math.PI
  );

  const centerOffsetRatio = Math.abs(x) / Math.max((colsCount * seatSpacingX) / 2, 1);
  const rowRatio = seat.grid_row / Math.max(rowsCount - 1, 1);

  let zoneLabel: SeatMetrics["zoneLabel"] = "Sweet Spot";
  if (rowRatio < 0.22) {
    zoneLabel = "Front Row (Steep)";
  } else if (centerOffsetRatio > 0.65) {
    zoneLabel = "Side Angle";
  } else if (rowRatio > 0.8) {
    zoneLabel = "Back Tier";
  }

  return {
    seatCode: seat.seat_code,
    distanceMeters: Number(distanceMeters.toFixed(1)),
    viewingAngleDeg,
    zoneLabel,
  };
}

export function Auditorium3D({
  rowsCount,
  colsCount,
  seats,
  selectedCodes,
  onSelectSeat,
}: {
  rowsCount: number;
  colsCount: number;
  seats: SeatItem[];
  selectedCodes: string[];
  onSelectSeat: (seat: SeatItem) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [viewFromSeatMode, setViewFromSeatMode] = useState(false);

  const activeSeat = useMemo(() => {
    if (selectedCodes.length === 0) return null;
    const lastCode = selectedCodes[selectedCodes.length - 1];
    return seats.find((s) => s.seat_code === lastCode) ?? null;
  }, [seats, selectedCodes]);

  const activeMetrics = useMemo(
    () => (activeSeat ? computeSeatViewMetrics(activeSeat, rowsCount, colsCount) : null),
    [activeSeat, rowsCount, colsCount]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060609);
    scene.fog = new THREE.FogExp2(0x060609, 0.022);

    const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 120);
    camera.position.set(0, rowsCount * 0.45 + 6.5, rowsCount * 1.1 + 5.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;

    // Cinematic lighting
    scene.add(new THREE.AmbientLight(0xd4d4d8, 0.42));
    const screenGlow = new THREE.PointLight(0xfbbf24, 3.2, 35);
    screenGlow.position.set(0, 3.5, -3.5);
    scene.add(screenGlow);

    const ceilingWash = new THREE.DirectionalLight(0x93c5fd, 0.45);
    ceilingWash.position.set(0, 14, 6);
    scene.add(ceilingWash);

    const seatSpacingX = 0.72;
    const rowSpacingZ = 1.05;
    const rowRiseY = 0.36;
    const screenZ = -4.2;
    const hallWidth = Math.max(colsCount * seatSpacingX + 3.2, 12);

    // Cinema Screen (2.39:1 Scope frame + glowing canvas)
    const screenW = Math.max(colsCount * seatSpacingX * 0.92, 9.5);
    const screenH = screenW / 2.25;
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(screenW + 0.5, screenH + 0.4, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 })
    );
    frameMesh.position.set(0, screenH / 2 + 1.1, screenZ - 0.1);
    scene.add(frameMesh);

    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(screenW, screenH),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
    );
    screenMesh.position.set(0, screenH / 2 + 1.1, screenZ);
    scene.add(screenMesh);

    // Acoustic side walls & floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(hallWidth + 4, rowsCount * rowSpacingZ + 14),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.95 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, rowsCount * 0.4);
    scene.add(floor);

    // Stadium risers + warm aisle step lights
    const riserMat = new THREE.MeshStandardMaterial({ color: 0x141418, roughness: 0.9 });
    const stepLightMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (let r = 0; r < rowsCount; r += 1) {
      const y = r * rowRiseY;
      const z = r * rowSpacingZ;
      const riser = new THREE.Mesh(
        new THREE.BoxGeometry(hallWidth, rowRiseY + 0.05, rowSpacingZ),
        riserMat
      );
      riser.position.set(0, y / 2, z);
      scene.add(riser);

      // Subtle amber step marker on left and right edges
      for (const side of [-1, 1]) {
        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.08), stepLightMat);
        marker.position.set(side * (hallWidth / 2 - 0.5), y + 0.05, z + rowSpacingZ * 0.42);
        scene.add(marker);
      }
    }

    // Detailed 3D Cinema Seats (cushion + angled backrest + armrests)
    const cushionGeo = new THREE.BoxGeometry(0.48, 0.14, 0.46);
    const backGeo = new THREE.BoxGeometry(0.48, 0.62, 0.12);
    const armGeo = new THREE.BoxGeometry(0.07, 0.18, 0.42);
    const armMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });

    const hitTargets: Array<{ mesh: THREE.Mesh; seat: SeatItem }> = [];

    for (const seat of seats) {
      const isSelected = selectedCodes.includes(seat.seat_code);
      const baseColor = isSelected
        ? 0xf59e0b
        : seat.category === "VIP"
        ? 0xeab308
        : seat.category === "RECLINER"
        ? 0x9333ea
        : seat.category === "PREMIUM"
        ? 0xb45309
        : seat.category === "COUPLE"
        ? 0xdb2777
        : seat.category === "WHEELCHAIR"
        ? 0x0284c7
        : 0x3f3f46;

      const seatMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.55,
        emissive: isSelected ? 0x78350f : 0x000000,
      });

      const x = (seat.grid_col - (colsCount - 1) / 2) * seatSpacingX;
      const y = seat.grid_row * rowRiseY;
      const z = seat.grid_row * rowSpacingZ;

      const group = new THREE.Group();
      group.position.set(x, y, z);

      const cushion = new THREE.Mesh(cushionGeo, seatMat);
      cushion.position.set(0, 0.32, 0);
      group.add(cushion);

      const backrest = new THREE.Mesh(backGeo, seatMat);
      backrest.position.set(0, 0.62, 0.2);
      backrest.rotation.x = 0.12;
      group.add(backrest);

      const leftArm = new THREE.Mesh(armGeo, armMat);
      leftArm.position.set(-0.26, 0.44, 0.02);
      group.add(leftArm);

      const rightArm = new THREE.Mesh(armGeo, armMat);
      rightArm.position.set(0.26, 0.44, 0.02);
      group.add(rightArm);

      scene.add(group);
      hitTargets.push({ mesh: cushion, seat });
      hitTargets.push({ mesh: backrest, seat });
    }

    // Camera positioning: Eye-level seat view vs. Auditorium orbit view
    if (viewFromSeatMode && activeSeat) {
      const x = (activeSeat.grid_col - (colsCount - 1) / 2) * seatSpacingX;
      const y = activeSeat.grid_row * rowRiseY + 1.15; // Seated eye height
      const z = activeSeat.grid_row * rowSpacingZ - 0.05;
      camera.position.set(x, y, z);
      controls.target.set(0, screenH / 2 + 1.0, screenZ);
    } else {
      controls.target.set(0, 2.0, rowsCount * 0.22);
    }
    controls.update();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitTargets.map((h) => h.mesh));
      if (hits.length > 0) {
        const hit = hitTargets.find((h) => h.mesh === hits[0].object);
        if (hit) onSelectSeat(hit.seat);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      controls.dispose();
      renderer.dispose();
    };
  }, [rowsCount, colsCount, seats, selectedCodes, viewFromSeatMode, activeSeat, onSelectSeat]);

  return (
    <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-zinc-400">
          Drag to orbit · Pinch/scroll to zoom · Tap any 3D chair to select
        </div>
        <button
          type="button"
          disabled={!activeSeat}
          onClick={() => setViewFromSeatMode((v) => !v)}
          className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-black disabled:opacity-40"
        >
          {viewFromSeatMode ? "Exit Seat View" : `View Screen From ${activeSeat?.seat_code ?? "Seat"}`}
        </button>
      </div>

      {activeMetrics && (
        <div className="flex flex-wrap gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <span>Seat: <strong>{activeMetrics.seatCode}</strong></span>
          <span>Zone: <strong>{activeMetrics.zoneLabel}</strong></span>
          <span>Est. Distance: <strong>{activeMetrics.distanceMeters} m</strong></span>
          <span>Horizontal Screen Angle: <strong>{activeMetrics.viewingAngleDeg}°</strong></span>
        </div>
      )}

      <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
        Simulated 3D auditorium & geometric viewing-angle preview — not an actual cinema photograph or laser measurement.
      </div>

      <div ref={mountRef} className="h-[460px] w-full overflow-hidden rounded-xl border border-zinc-800" />
    </div>
  );
}
