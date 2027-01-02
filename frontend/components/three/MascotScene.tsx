"use client";

import { useEffect, useMemo } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { Mascot, type MascotProps } from "./Mascot";
import { CHARACTER_BY_ID, isVehicle } from "@/lib/data";
import { isQuiet } from "@/lib/quiet";

/**
 * Yengil "dog‘" soya: radial gradientli tekislik. Haqiqiy soya xaritasi va ContactShadows har kadrda sahnani
 * qayta chizadi (100k+ uchburchakli modellarda juda og‘ir) — bu esa deyarli bepul.
 */
function BlobShadow({ vehicle }: { vehicle: boolean }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(20,24,40,0.42)");
    grad.addColorStop(0.55, "rgba(20,24,40,0.18)");
    grad.addColorStop(1, "rgba(20,24,40,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} scale={vehicle ? [3.4, 1.9, 1] : [2.1, 2.1, 1]} renderOrder={-1}>
      <planeGeometry />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Kadrlar sonini cheklaydi: shaxmat kabi sahifalarda qahramon protsessorni band qilmaydi. */
function Ticker({ fps }: { fps: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const id = setInterval(() => {
      if (!isQuiet() && !document.hidden) invalidate();
    }, 1000 / fps);
    return () => clearInterval(id);
  }, [fps, invalidate]);
  return null;
}

export default function MascotScene(props: MascotProps & { compact?: boolean; paused?: boolean; fps?: number }) {
  // Mashinalar past va keng — kamera biroz pastroqqa va uzoqroqqa qaraydi.
  const c = CHARACTER_BY_ID[props.id];
  const vehicle = isVehicle(c);
  // Kod bilan yasalgan qahramonlar uchun studiya yoritishi: yumshoq panellar va orqa yorug‘lik (tashqi fayl yuklanmaydi).
  const studio = c.extra !== "minion";
  return (
    <Canvas
      key={vehicle ? "vehicle" : "figure"} // kamera faqat yaratilganda yo'naltiriladi — turi almashsa qayta yaratamiz
      frameloop={props.paused ? "never" : props.fps ? "demand" : "always"}
      dpr={props.fps ? [1, 1.25] : [1, 1.5]}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      camera={{ position: [0, vehicle ? 1.6 : 1.35, (props.compact ? 5.6 : 5.0) + (vehicle ? 0.4 : 0)], fov: 34 }}
      onCreated={({ camera }) => camera.lookAt(0, vehicle ? 0.65 : 1.05, 0)}
    >
      {!!props.fps && !props.paused && <Ticker fps={props.fps} />}
      <hemisphereLight args={["#ffffff", "#cdebd6", studio ? 0.7 : 1.15]} />
      <directionalLight position={[3, 5, 4]} intensity={studio ? 1.3 : 1.6} />
      <directionalLight position={[-4, 2, -2]} intensity={0.5} color="#a8dcbb" />
      {studio && (
        <>
          <directionalLight position={[-1.5, 3.5, -4]} intensity={0.9} color="#fff1dd" />
          <Environment resolution={128} environmentIntensity={0.7}>
            <Lightformer form="rect" intensity={2.4} position={[0, 5, 4]} scale={[8, 4, 1]} />
            <Lightformer form="rect" intensity={1.1} position={[-5, 2, 2]} scale={[3, 6, 1]} color="#cdebd6" />
            <Lightformer form="rect" intensity={1.3} position={[5, 1, -3]} scale={[3, 6, 1]} color="#fde7d0" />
          </Environment>
        </>
      )}
      <Mascot {...props} />
      <BlobShadow vehicle={vehicle} />
    </Canvas>
  );
}
