"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Sphère de particules qui "parle" : la surface ondule comme un signal vocal.
 * - Suit le pointeur (inclinaison + onde locale).
 * - `pulse` (0..1) gonfle l'onde quand on tape au clavier.
 * - `state` : "error" la fait trembler en rouge, "success" l'éclate vers l'extérieur.
 */

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  uniform float uBurst;
  uniform float uShake;
  uniform vec3 uPointer;
  attribute float aSeed;
  varying float vGlow;
  varying float vSeed;

  // Bruit léger (somme de sinus) : assez pour donner une surface vivante
  float wave(vec3 n, float t) {
    return sin(n.x * 4.0 + t * 1.3) * 0.5
         + sin(n.y * 5.0 - t * 1.7 + n.z * 2.0) * 0.35
         + sin(n.z * 6.0 + t * 2.1 + n.x * 3.0) * 0.25;
  }

  void main() {
    vec3 n = normalize(position);
    float t = uTime;

    // Bandes horizontales façon spectre vocal
    float band = sin(n.y * 18.0 - t * 3.0) * 0.5 + 0.5;
    float disp = wave(n, t) * (0.07 + uPulse * 0.22) + band * (0.02 + uPulse * 0.08);

    // Onde locale vers le pointeur
    float d = distance(n, normalize(uPointer));
    disp += exp(-d * 4.0) * (0.12 + uPulse * 0.1) * (0.6 + 0.4 * sin(t * 6.0 - d * 12.0));

    // Tremblement d'erreur
    disp += sin(t * 40.0 + aSeed * 30.0) * 0.03 * uShake;

    vec3 p = n * (1.0 + disp + uBurst * (1.2 + aSeed * 2.5));
    vGlow = clamp(disp * 5.0 + 0.45 + band * 0.2, 0.0, 1.0);
    vSeed = aSeed;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (1.6 + aSeed * 2.4 + vGlow * 2.0) * (6.0 / -mv.z);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uErr;
  uniform float uShake;
  uniform float uBurst;
  uniform float uAlpha;
  varying float vGlow;
  varying float vSeed;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, r);
    vec3 col = mix(uB, uA, vGlow);
    col = mix(col, uErr, uShake * 0.8);
    float a = soft * (0.35 + vGlow * 0.65) * (1.0 - uBurst) * uAlpha;
    gl_FragColor = vec4(col, a);
  }
`;

const PALETTE = {
  dark: { a: "#f2ddb0", b: "#6f5cff", err: "#ff7a6b", alpha: 1 },
  light: { a: "#1d4ed8", b: "#38bdf8", err: "#dc2626", alpha: 0.9 },
};

export type OrbState = "idle" | "error" | "success";

interface Props {
  pulse: number;
  state: OrbState;
  theme: "dark" | "light";
  reducedMotion: boolean;
}

function fibonacciSphere(count: number) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    pos[i * 3] = Math.cos(th) * r;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(th) * r;
    seed[i] = Math.random();
  }
  return { pos, seed };
}

export default function VoiceOrb({ pulse, state, theme, reducedMotion }: Props) {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const { pointer, size } = useThree();
  const count = size.width < 700 ? 5000 : 9000;

  const geometry = useMemo(() => {
    const { pos, seed } = fibonacciSphere(count);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    return g;
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPulse: { value: 0 },
          uBurst: { value: 0 },
          uShake: { value: 0 },
          uPointer: { value: new THREE.Vector3(0, 0, 1) },
          uA: { value: new THREE.Color() },
          uB: { value: new THREE.Color() },
          uErr: { value: new THREE.Color() },
          uAlpha: { value: 1 },
        },
      }),
    []
  );

  useEffect(() => {
    const p = PALETTE[theme];
    material.uniforms.uA.value.set(p.a);
    material.uniforms.uB.value.set(p.b);
    material.uniforms.uErr.value.set(p.err);
    material.uniforms.uAlpha.value = p.alpha;
    // Le mode clair ne supporte pas bien le mélange additif (tout devient blanc)
    material.blending = theme === "light" ? THREE.NormalBlending : THREE.AdditiveBlending;
    material.needsUpdate = true;
  }, [theme, material]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  const shake = useRef(0);
  useEffect(() => {
    if (state === "error") shake.current = 1;
  }, [state]);

  useFrame((_, delta) => {
    const u = material.uniforms;
    const dt = Math.min(delta, 0.05);
    if (!reducedMotion) u.uTime.value += dt;
    u.uPulse.value += (pulse - u.uPulse.value) * Math.min(1, dt * 6);
    shake.current = Math.max(0, shake.current - dt * 1.6);
    u.uShake.value = shake.current;
    const burstTarget = state === "success" ? 1 : 0;
    u.uBurst.value += (burstTarget - u.uBurst.value) * Math.min(1, dt * (state === "success" ? 2.2 : 8));

    // Le pointeur oriente la sphère et attire l'onde
    u.uPointer.value.set(pointer.x * 1.2, pointer.y * 1.2, 0.8);
    const g = group.current;
    if (g && !reducedMotion) {
      g.rotation.y += dt * (0.12 + Math.abs(pointer.x) * 0.25);
      g.rotation.x += (-pointer.y * 0.35 - g.rotation.x) * Math.min(1, dt * 2.5);
      g.position.x += (pointer.x * 0.15 - g.position.x) * Math.min(1, dt * 2);
    }
    if (ring.current && !reducedMotion) {
      ring.current.rotation.z += dt * 0.25;
      const s = 1.32 + u.uPulse.value * 0.1 + u.uBurst.value * 1.5;
      ring.current.scale.setScalar(s);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = (theme === "light" ? 0.3 : 0.35) * (1 - u.uBurst.value);
    }
  });

  return (
    <>
      <group position={[0, 0.42, 0]}>
      <group ref={group}>
        <points geometry={geometry} material={material} />
      </group>
      <mesh ref={ring} rotation={[Math.PI / 2.25, 0.18, 0]}>
        <torusGeometry args={[1, 0.003, 8, 200]} />
        <meshBasicMaterial color={PALETTE[theme].a} transparent opacity={0.35} />
      </mesh>
      </group>
    </>
  );
}
