"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/**
 * A field of points shaped like a living sound spectrum.
 * - Slow travelling waves at rest.
 * - A ripple follows the pointer.
 * - `energy` (0..1) raises the amplitude while a NAS scan is running.
 */

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  attribute float aSeed;
  varying float vHeight;
  varying float vEdge;

  void main() {
    vec3 p = position;
    float t = uTime * 0.45;

    // Layered "spectrum" waves travelling along x
    float w = sin(p.x * 0.55 + t) * 0.35
            + sin(p.x * 1.3 - t * 1.6 + p.z * 0.4) * 0.18
            + sin(p.z * 0.9 + t * 0.8) * 0.12;

    // Pulses like voice activity, stronger while scanning
    float pulse = sin(p.x * 2.4 + t * 3.0 + aSeed * 6.2831) * 0.08 * (0.4 + uEnergy * 1.6);

    // Pointer ripple
    float d = distance(p.xz, uPointer);
    float ripple = sin(d * 3.2 - uTime * 4.0) * exp(-d * 0.9) * 0.55 * uPointerStrength;

    p.y += (w + pulse) * (0.8 + uEnergy * 0.9) + ripple;
    vHeight = p.y;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (2.0 + aSeed * 2.2) * (13.0 / -mv.z);

    // Fade the borders of the field
    vEdge = smoothstep(11.0, 6.0, abs(position.x)) * smoothstep(5.5, 2.0, abs(position.z));
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uGold;
  uniform vec3 uViolet;
  uniform float uEnergy;
  varying float vHeight;
  varying float vEdge;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, r);
    vec3 col = mix(uViolet, uGold, smoothstep(-0.5, 0.7, vHeight));
    float alpha = soft * vEdge * (0.55 + uEnergy * 0.3 + smoothstep(0.2, 0.9, vHeight) * 0.45);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface Props {
  energy: number;
  reducedMotion: boolean;
  theme?: "dark" | "light";
}

const PALETTE = {
  dark: { a: "#e3c58b", b: "#6f5cff" },
  light: { a: "#1d4ed8", b: "#38bdf8" },
};

export default function WaveField({ energy, reducedMotion, theme = "dark" }: Props) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const pointerTarget = useRef(new THREE.Vector2(0, 0));
  const pointerStrength = useRef(0);
  const { size } = useThree();

  const geometry = useMemo(() => {
    const cols = 190;
    const rows = 64;
    const positions = new Float32Array(cols * rows * 3);
    const seeds = new Float32Array(cols * rows);
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        positions[i * 3] = (c / (cols - 1) - 0.5) * 24;
        positions[i * 3 + 1] = 0;
        positions[i * 3 + 2] = (r / (rows - 1) - 0.5) * 11;
        seeds[i] = Math.random();
        i++;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    return g;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uPointerStrength: { value: 0 },
      uGold: { value: new THREE.Color("#e3c58b") },
      uViolet: { value: new THREE.Color("#6f5cff") },
    }),
    []
  );

  useEffect(() => {
    uniforms.uGold.value.set(PALETTE[theme].a);
    uniforms.uViolet.value.set(PALETTE[theme].b);
  }, [theme, uniforms]);

  useFrame((state, delta) => {
    const m = material.current;
    if (!m) return;
    const u = m.uniforms;
    if (!reducedMotion) u.uTime.value += delta;
    u.uEnergy.value += (energy - u.uEnergy.value) * Math.min(1, delta * 1.5);

    // Pointer in field coordinates (canvas ignores events; we read the global pointer)
    const px = state.pointer.x;
    const py = state.pointer.y;
    pointerTarget.current.set(px * 10, -py * 4.5 + 0.5);
    u.uPointer.value.lerp(pointerTarget.current, Math.min(1, delta * 3));
    const moving = Math.abs(px) + Math.abs(py) > 0 ? 1 : 0;
    pointerStrength.current += (moving - pointerStrength.current) * Math.min(1, delta * 2);
    u.uPointerStrength.value = reducedMotion ? 0 : pointerStrength.current;
  });

  return (
    <points geometry={geometry} rotation={[0.08, 0, 0]} position={[0, size.width < 700 ? -0.2 : -0.5, 0]}>
      <shaderMaterial
        ref={material}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        // Additive light vanishes on a white page: blend normally in the light theme
        blending={theme === "light" ? THREE.NormalBlending : THREE.AdditiveBlending}
      />
    </points>
  );
}
