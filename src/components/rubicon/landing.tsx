import { ArrowRight, ArrowUpRight, GitBranch, ScanLine, Terminal } from "lucide-react";
import { Hero3D } from "./hero-3d";
import { LiveProof } from "./proof";
import { WorkspaceLink } from "./shell";

const layers = [
  { title: "Property fuzzer", label: "Layer 01", description: "Probe every tool schema with deterministic boundary cases. See what escapes and which legitimate workflows still pass.", href: "/simulator", link: "Open simulator", icon: ScanLine },
  { title: "Adaptive red-teamer", label: "Layer 02", description: "Compare Amazon Ergo scenarios across eight threat classes against the same agent with and without its policy gateway.", href: "/simulator", link: "Explore red-team runs", icon: GitBranch },
  { title: "Break It Yourself", label: "Layer 03", description: "Write a prompt and let Nova Micro interpret it. Inspect each proposed tool call alongside its Cedar verdict.", href: "/playground", link: "Enter playground", icon: Terminal },
];

function LayerDiagram({ index }: { index: number }) {
  return <svg viewBox="0 0 320 100" fill="none" aria-hidden="true" className="layer-diagram">
    {index === 0 ? <>
      {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M12 ${15+i*7}H70 C105 ${15+i*7}, 100 50, 137 50 H207`} stroke={i % 3 === 0 ? "#6ba58e" : "#324d42"} />)}
      <path d="M164 15v69m8-69v69" stroke="#8ee4ba" strokeWidth="2" strokeDasharray="2 3"/>
      {[0,1,2].map((n) => <g key={n}><path d={`M190 50Q215 50 234 ${28+n*21}H298`} stroke="#4d7361"/><circle cx="290" cy={28+n*21} r="2.5" fill="#7ce8b9"/></g>)}
    </> : index === 1 ? <>
      <g stroke="#4c665a">{[18,50,82].map(y => <g key={y}><path d={`M44 50C93 50 84 ${y} 125 ${y} S184 50 217 50H280`}/><circle cx="125" cy={y} r="4.5" fill="#14221b"/></g>)}</g>
      <path d="M44 50H280" stroke="#65a98b" strokeDasharray="3 6"/>{[44,217,280].map(x => <path key={x} d={`m${x} 43 7 7-7 7-7-7Z`} fill="#214336" stroke="#8de4b7"/>)}
    </> : <>
      <rect x="30" y="19" width="168" height="63" rx="6" stroke="#526459" fill="#141c18"/>
      <path d="m45 39 7 6-7 6m14 0h27m-41 14h48m8 0h41" stroke="#91c9a9" strokeWidth="2"/>
      <path d="M198 50h20q8 0 8-9v-5q0-6 7-6h38m-73 20h20q8 0 8 9v5q0 6 7 6h38" stroke="#698d79"/>
      <circle cx="277" cy="30" r="6" stroke="#7cd5a9"/><path d="m273 66 8 8m0-8-8 8" stroke="#c88790"/>
    </>}
  </svg>;
}

export function Landing() {
  return <main id="main-content" tabIndex={-1} className="overview">
    <section className="landing-stage"><div className="frame stage-grid">
      <div className="stage-copy">
        <div className="stack-pill"><span className="status-dot"/> AWS Amplify Gen 3 · Cedar WASM · Amazon Ergo &amp; Nova Micro</div>
        <h1>Hold the line before your AI agent crosses the <em>point of no return.</em></h1>
        <p>Crash-test tool-using agents before production. Compare what a prompt allows with what a Cedar policy enforces.</p>
        <div className="hero-actions"><WorkspaceLink className="button primary" href="/simulator">Launch Crash-Test Simulator <ArrowRight size={17}/></WorkspaceLink>
          <WorkspaceLink className="button secondary" href="/playground">Try Break It Yourself <ArrowUpRight size={16}/></WorkspaceLink></div>
      </div>
      <Hero3D />
    </div></section>
    <div className="frame"><LiveProof /></div>
    <section className="frame architecture" aria-labelledby="architecture-title">
      <div className="section-intro"><div><p className="eyebrow">Verification architecture</p><h2 id="architecture-title">Three layers of verification.</h2></div></div>
      <div className="architecture-grid">{layers.map(({ title, description, label, href, link, icon: Icon }, index) =>
        <WorkspaceLink className="surface architecture-card" key={title} href={href}>
          <div className="architecture-card-top"><span className="architecture-icon"><Icon size={19}/></span><span className="mono muted">{label}</span></div>
          <LayerDiagram index={index}/><h3>{title}</h3><p>{description}</p><span className="card-link">{link}<ArrowUpRight size={15}/></span>
        </WorkspaceLink>)}</div>
    </section>
    <div className="frame"><section className="boundary-story" aria-label="The Rubicon boundary and policy cost architecture">
      <article className="history-card">
        <svg viewBox="0 0 240 230" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
          {Array.from({length: 15}, (_, i) => <path key={i} transform={`translate(${(i-7)*7} 0)`} d="M120 -20c-60 48 42 55-8 102s5 64-17 94-57 43-45 78" stroke={i === 7 ? "#59957d" : "#263c33"} strokeWidth={i === 7 ? 2 : .85}/>)}
          <path d="m42 101 97 39" stroke="#b4c2ba" strokeDasharray="3 5"/><circle cx="90" cy="120" r="4" stroke="#a4e3bb"/>
        </svg>
        <div><p className="eyebrow">The Rubicon · 49 BC</p><h2>A boundary with consequences.</h2>
          <p>When Caesar crossed the Rubicon, the decision was irreversible. For an AI agent, that moment is a tool call. Rubicon evaluates it while there’s still time to stop.</p></div>
      </article>
      <article className="routing-card"><p className="eyebrow">Inference economics</p><h2>Three tiers. One budget.</h2>
        <ol>{[["Cedar WASM","Local policy enforcement","$0.00"],["Nova Micro","Prompt interpretation","Tier 1"],["Amazon Ergo","Compilation & red-team","Tier 2"]].map(([name,use,tag], i) =>
          <li key={name}><span className="tier-index">0{i}</span><div><strong>{name}</strong><small>{use}</small></div><span className="mono">{tag}</span></li>)}</ol>
        <WorkspaceLink href="/governance" className="card-link">Inspect FinOps <ArrowUpRight size={15}/></WorkspaceLink>
      </article>
    </section>
    <section className="launch-banner"><div><p className="eyebrow">Live simulator</p><h2>Test your agent’s limits.</h2></div>
      <WorkspaceLink href="/simulator" className="button primary">Launch Crash-Test Simulator <ArrowRight size={17}/></WorkspaceLink></section>
    </div>
  </main>;
}
