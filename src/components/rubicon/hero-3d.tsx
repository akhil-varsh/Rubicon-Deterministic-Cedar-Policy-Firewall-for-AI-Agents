"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

function LatticeFallback() {
  return <svg className="lattice-fallback" aria-hidden="true" viewBox="0 0 540 500" fill="none">
    <defs>
      <radialGradient id="crystal-a" cx=".28" cy=".28" r=".86" gradientUnits="objectBoundingBox">
        <stop stopColor="#cdffea" /><stop offset=".3" stopColor="#59edb5" /><stop offset="1" stopColor="#00694f" />
      </radialGradient>
      <linearGradient id="crystal-b" x2=".3" y2="1"><stop stopColor="#47efb1"/><stop offset="1" stopColor="#034b3b"/></linearGradient>
    </defs>
    <g stroke="#48b392" opacity=".42" strokeWidth=".85">
      <ellipse cx="270" cy="248" rx="226" ry="83" transform="rotate(-28 270 248)" />
      <ellipse cx="270" cy="248" rx="181" ry="105" transform="rotate(49 270 248)" strokeDasharray="2 5"/>
    </g>
    <g stroke="#8fd6bf" strokeWidth="1" strokeLinejoin="round" fill="#102820" fillOpacity=".22">
      <path d="m254 77 121 47 61 122-61 118-131 42-119-89-21-122Z"/>
      <path d="m254 77-40 118 110-29 51-42m-51 42 112 80-115 58 54 60M125 317l89-122 107 109-77 102m-140-211h110l40-118m-129 240 196-13 3-138"/>
    </g>
    <g stroke="#abffe1" strokeWidth="1" strokeLinejoin="round">
      <path d="m254 141 80 37 27 86-63 73-85-14-38-83Z" fill="url(#crystal-b)"/>
      <path d="m254 141-13 80 93-43Z" fill="#a1fbd6"/><path d="m175 240 66-19 13-80Z" fill="#46d8aa"/>
      <path d="m241 221 57 116 36-159Z" fill="url(#crystal-a)"/><path d="m241 221-28 102 85 14Z" fill="#058463"/>
      <path d="m361 264-27-86-36 159Z" fill="#096c54"/>
    </g>
    <g fill="#bffde3">{[[254,77],[375,124],[436,246],[375,364],[244,406],[125,317],[104,195],[214,195],[324,166],[321,304]].map(([x,y]) =>
      <circle key={x + "," + y} cx={x} cy={y} r="2.6" />)}</g>
  </svg>;
}

export function Hero3D() {
  const host = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const motion = useRef({ paused: false, update: () => {} });

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const element = container;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    async function start() {
      const THREE = await import("three");
      if (cancelled) return;
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
      camera.position.set(0, .18, 8.65);
      camera.lookAt(0, 0, 0);
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
      element.appendChild(renderer.domElement);

      const lattice = new THREE.Group();
      const boundary = new THREE.Group();
      const core = new THREE.Group();
      scene.add(lattice);
      lattice.add(core, boundary);

      const crystal = new THREE.IcosahedronGeometry(1.21, 0);
      const facetColors = [0x0b815e, 0x62ffd1, 0x149a74, 0xa5ffe0, 0x31ce99, 0x196952];
      const colors: number[] = [];
      for (let i = 0; i < crystal.attributes.position.count / 3; i++) {
        const color = new THREE.Color(facetColors[(i * 7) % facetColors.length]);
        for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
      }
      crystal.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      core.add(new THREE.Mesh(crystal, new THREE.MeshStandardMaterial({
        vertexColors: true, metalness: .23, roughness: .28, flatShading: true, emissive: 0x063629, emissiveIntensity: .55,
      })));
      function edges(geometry: typeof crystal, color: number, opacity: number) {
        return new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 1),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      }
      core.add(edges(crystal, 0xc2ffdf, .82));
      const shield = new THREE.IcosahedronGeometry(1.9, 1);
      boundary.add(edges(shield, 0x82c9b3, .46));
      boundary.add(new THREE.Points(shield, new THREE.PointsMaterial({ size: .026, color: 0xc4ffe7 })));
      const rim = new THREE.IcosahedronGeometry(1.94, 0);
      boundary.add(edges(rim, 0xafffdc, .62));
      rim.dispose();
      scene.add(new THREE.HemisphereLight(0xe9fff6, 0x11563e, 1.7));
      const key = new THREE.DirectionalLight(0xe6fff3, 2);
      key.position.set(-2, 4, 3);
      scene.add(key);
      const light = new THREE.DirectionalLight(0x61eec6, 1.5);
      light.position.set(4, -1, 1);
      scene.add(light);

      const orbitMaterial = new THREE.LineBasicMaterial({ color: 0x68b89f, transparent: true, opacity: .45 });
      const probeGeometry = new THREE.OctahedronGeometry(.044);
      const probeMaterial = new THREE.MeshBasicMaterial({ color: 0xb8ffe2 });
      const orbits = [2.48, 2.16].map((radius, i) => {
        const group = new THREE.Group();
        group.rotation.set(i ? .92 : 1.18, i ? .62 : -.15, i ? -.72 : .63);
        lattice.add(group);
        const path = new THREE.EllipseCurve(0, 0, radius, radius * .92, 0, Math.PI * 2, false, 0);
        const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(path.getPoints(144).slice(0, -1)), orbitMaterial);
        group.add(ring);
        const probes = [0, 1, 2].map(() => {
          const probe = new THREE.Mesh(probeGeometry, probeMaterial);
          group.add(probe);
          return probe;
        });
        return { probes, radius };
      });

      let frame = 0;
      let time = 0;
      let last = 0;
      let visible = true;
      let lost = false;
      const pointer = { x: 0, y: 0 };
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      function draw(now: number) {
        frame = 0;
        if (cancelled || lost || !visible || document.hidden) return;
        const moving = !motion.current.paused && !media.matches;
        if (moving && last) time += Math.min((now - last) / 1000, .05);
        last = now;
        lattice.rotation.x += ((moving ? pointer.y : 0) * .17 - lattice.rotation.x) * .07;
        lattice.rotation.y += ((moving ? pointer.x : 0) * .29 - lattice.rotation.y) * .07;
        core.rotation.set(.22 + time * .065, .36 + time * .19, -.14);
        boundary.rotation.set(.38, .4 - time * .095, -.22);
        orbits.forEach(({ probes, radius }, index) => probes.forEach((probe, j) => {
          const angle = time * (index ? -.36 : .32) + j * 2 * Math.PI / 3 + index;
          probe.position.set(radius * Math.cos(angle), radius * .92 * Math.sin(angle), 0);
        }));
        renderer.render(scene, camera);
        if (moving) frame = requestAnimationFrame(draw);
      }
      function update() {
        cancelAnimationFrame(frame);
        last = 0;
        frame = requestAnimationFrame(draw);
      }
      function resize() {
        const { width, height } = element.getBoundingClientRect();
        if (!width || !height) return;
        camera.aspect = width / height;
        camera.position.z = 8.65 / Math.min(1, camera.aspect);
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
        update();
      }
      function tilt(event: PointerEvent) {
        const box = element.getBoundingClientRect();
        pointer.x = (event.clientX - box.left) / box.width * 2 - 1;
        pointer.y = (event.clientY - box.top) / box.height * 2 - 1;
      }
      function reset() { pointer.x = pointer.y = 0; }
      function contextLost(event: Event) { event.preventDefault(); lost = true; cancelAnimationFrame(frame); setLive(false); }
      function restored() { lost = false; resize(); setLive(true); }
      const size = new ResizeObserver(resize);
      const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
      size.observe(element);
      visibility.observe(element);
      element.addEventListener("pointermove", tilt);
      element.addEventListener("pointerleave", reset);
      renderer.domElement.addEventListener("webglcontextlost", contextLost);
      renderer.domElement.addEventListener("webglcontextrestored", restored);
      media.addEventListener("change", update);
      document.addEventListener("visibilitychange", update);
      motion.current.update = update;
      dispose = () => {
        motion.current.update = () => {};
        cancelAnimationFrame(frame);
        size.disconnect();
        visibility.disconnect();
        media.removeEventListener("change", update);
        document.removeEventListener("visibilitychange", update);
        element.removeEventListener("pointermove", tilt);
        element.removeEventListener("pointerleave", reset);
        renderer.domElement.removeEventListener("webglcontextlost", contextLost);
        renderer.domElement.removeEventListener("webglcontextrestored", restored);
        const geometries = new Set<InstanceType<typeof THREE.BufferGeometry>>();
        const materials = new Set<InstanceType<typeof THREE.Material>>();
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
            geometries.add(object.geometry);
            for (const material of [object.material].flat()) materials.add(material);
          }
        });
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
      resize();
      setLive(true);
    }
    void start().catch(() => { if (!cancelled) setLive(false); });
    return () => { cancelled = true; dispose?.(); };
  }, []);

  function toggle() {
    motion.current.paused = !paused;
    setPaused(!paused);
    motion.current.update();
  }
  return <figure className="lattice-figure" aria-label="Rubicon Defense Lattice, an emerald core inside a faceted policy boundary with orbiting probes">
    <div className="lattice-plot" data-live={live}>
      <LatticeFallback />
      <div ref={host} className="lattice-canvas" aria-hidden="true" />
      <div className="lattice-axis" aria-hidden="true">Y<br/>└─ X</div>
      {live && <button className="lattice-toggle" onClick={toggle} aria-label={paused ? "Resume lattice rotation" : "Pause lattice rotation"}>
        {paused ? <Play size={14} /> : <Pause size={14} />}</button>}
    </div>
    <figcaption><span><i /> Defense lattice</span><span>Core / Boundary / Probes</span></figcaption>
  </figure>;
}
