import Link from "next/link";
import HeroDemo from "@/components/HeroDemo";
import { Brand } from "@/components/Logo";
import * as I from "@/components/Icons";
import { demoMachine } from "@/lib/demo";
import { toPublic } from "@/lib/server-utils";

export default function Home() {
  const machine = toPublic(demoMachine());
  return (
    <>
      <div className="wrap">
        <header className="topbar">
          <Brand />
          <nav className="topnav" aria-label="Main">
            <Link href="/fixture">Test panel</Link>
            <Link href="/owner">Owners</Link>
          </nav>
        </header>

        <section className="hero">
          <div>
            <div className="eyebrow">An AI-powered visual assistant for the physical world</div>
            <h1 style={{ marginTop: 14 }}>Point.<br />Ask.<br /><span className="hl">Press.</span></h1>
            <p className="hero-sub">Point your phone at a machine, say what you want in your language, and see exactly which button to press.</p>
            <div className="hero-ctas">
              <Link className="btn btn-primary" href="/m/pt01/scan"><I.Camera /> Scan a machine</Link>
              <Link className="btn" href="/scan">Instant scan</Link>
              <Link className="btn btn-ghost" href="/owner">Owner centre</Link>
            </div>
          </div>
          <HeroDemo machine={machine} />
        </section>

        <section className="steps3" aria-label="How it works">
          <div className="s"><div className="n">01</div><div><h3>Point</h3><p>Scan the QR sticker, or just aim the camera. Computer vision finds the panel and tracks it.</p></div></div>
          <div className="s"><div className="n">02</div><div><h3>Ask</h3><p>Type or say what you want, in English, हिन्दी, Hinglish or Español.</p></div></div>
          <div className="s"><div className="n">03</div><div><h3>Press</h3><p>Numbered rings light up the exact controls, one step at a time.</p></div></div>
        </section>

        <h2 className="h2">Not a chatbot guessing.</h2>
        <section className="diff">
          <div className="card d"><I.Shield /><h3>Owner-verified</h3><p>The owner confirms every button once. Guests only ever see controls that really exist.</p></div>
          <div className="card d"><I.Hand /><h3>Spatial</h3><p>Guidance lands on the physical button, not in a paragraph you have to decode.</p></div>
          <div className="card d"><I.Spark /><h3>State-aware</h3><p>It knows that turning the dial resets the temperature, so press counts are exact. When it can&apos;t know, it says “until the display shows 40°C”.</p></div>
          <div className="card d"><I.Lock /><h3>House rules</h3><p>“No 90°C, it shrinks the sheets.” Owner rules are enforced in code, not left to the AI&apos;s goodwill.</p></div>
        </section>

        <h2 className="h2">Made for shared machines</h2>
        <section className="uses">
          <span className="use"><I.Bed /> Airbnbs &amp; hotels</span>
          <span className="use"><I.Users /> Hostels</span>
          <span className="use"><I.Washer /> Shared laundries</span>
          <span className="use"><I.Building /> Offices</span>
          <span className="use"><I.Coffee /> Care homes</span>
        </section>

        <section className="final-cta">
          <div>
            <h2 className="h2">Put a sticker on it.</h2>
            <p style={{ margin: 0, opacity: 0.85 }}>Photograph the panel, check what the AI found, print the QR code. About five minutes per machine.</p>
          </div>
          <div className="row">
            <a className="btn btn-primary" href="/new"><I.Camera /> Set up a machine</a>
            <Link className="btn" href="/s/demo"><I.Qr /> Demo sticker</Link>
          </div>
        </section>

        <footer className="site-foot">
          <span>Press This · hackathon MVP</span>
          <span>The demo washer is an illustration, not a real product.</span>
        </footer>
      </div>
    </>
  );
}
