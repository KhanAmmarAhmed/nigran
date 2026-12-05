import { motion } from "framer-motion";
import { LuArrowRight, LuEyeOff, LuLayoutGrid, LuLink, LuLock, LuMessageSquare, LuShieldCheck, LuZap } from "react-icons/lu";
import { Logo } from "@/components/Logo";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const FEATURES = [
  { icon: LuLayoutGrid, title: "Live screen wall", text: "Every shared screen in one grid. Click any tile to enlarge it in higher quality." },
  { icon: LuMessageSquare, title: "Instant messages", text: "Speak to one student or the whole room without leaving your desk." },
  { icon: LuLock, title: "Focus lock", text: "Cover the Nigraan page on student devices when you need attention." },
  { icon: LuLink, title: "Share a link", text: "Send the right page to everyone. Students click to open it." },
  { icon: LuZap, title: "Peer to peer video", text: "Screens travel over encrypted WebRTC and are not stored on the server." },
  { icon: LuEyeOff, title: "Student stays informed", text: "Consent before joining, a visible banner while sharing, and a stop button." },
];
const STEPS = [["Teacher opens a room", "Sign in and get a six character code."], ["Students join", "They enter the code, agree, and choose what to share."], ["Guide the class", "Watch, message, lock and send links from one dashboard."]];
const rise = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-40px" } };

export default function Landing() {
  return (
    <div className="grid-bg min-h-screen overflow-hidden">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex gap-2">
          <a href="#/join" className={buttonVariants({ variant: "ghost", size: "sm" })}>Join class</a>
          <a href="#/teacher" className={buttonVariants({ variant: "outline", size: "sm" })}>Teacher sign in</a>
        </div>
      </nav>

      <header className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 lg:grid-cols-2 lg:py-24">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-signal/30 bg-signal/10 px-3 py-1 text-xs font-semibold text-signal"><LuShieldCheck />For classrooms and libraries</p>
          <h1 className="text-5xl leading-[1.05] font-bold sm:text-6xl">Your whole room,<br /><span className="text-signal">on one screen.</span></h1>
          <p className="mt-6 max-w-lg text-lg text-mist">Nigraan shows the screens students share from PCs and Chromebooks, live in your browser. Nothing to install.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#/teacher" className={buttonVariants({ size: "lg" })}>Open a classroom<LuArrowRight /></a>
            <a href="#/demo" className={buttonVariants({ variant: "outline", size: "lg" })}>Try the demo</a>
          </div>
        </motion.div>
        <motion.div aria-hidden initial={{ opacity: 0, rotateX: 18, y: 40 }} animate={{ opacity: 1, rotateX: 6, y: 0 }} transition={{ duration: 0.9, delay: 0.15 }} style={{ transformPerspective: 1200 }}>
          <Card className="grid grid-cols-3 gap-3 p-4 shadow-[0_40px_120px_-40px_rgb(92_242_181/0.45)]">
            {Array.from({ length: 9 }, (_, i) => (
              <motion.div key={i} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.4 + i * 0.07 }} className={cn("aspect-video rounded-lg border bg-ink p-2", i === 4 ? "border-signal" : "border-line")}>
                <div className="mb-1.5 h-1.5 w-1/3 rounded bg-signal/60" />
                {[85, 60, 72].map((w, j) => (
                  <motion.div key={j} className="mb-1 h-1 rounded bg-mist/30" animate={{ width: [`${w - 35}%`, `${w}%`, `${w - 35}%`] }} transition={{ duration: 3 + ((i + j) % 4), repeat: Infinity }} />
                ))}
              </motion.div>
            ))}
          </Card>
        </motion.div>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="mb-8 text-3xl font-bold">Built for the teacher's desk</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} {...rise} transition={{ delay: (i % 3) * 0.1 }} whileHover={{ y: -6 }}>
              <Card className="h-full p-6"><f.icon className="mb-4 size-7 text-signal" /><h3 className="font-semibold">{f.title}</h3><p className="mt-2 text-sm text-mist">{f.text}</p></Card>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="mb-8 text-3xl font-bold">Three steps</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <motion.li key={title} {...rise} transition={{ delay: i * 0.12 }} className="border-t-2 border-signal/50 pt-4">
              <span className="font-mono text-sm text-signal">0{i + 1}</span><h3 className="mt-1 text-xl font-semibold">{title}</h3><p className="mt-1 text-sm text-mist">{text}</p>
            </motion.li>
          ))}
        </ol>
        <p className="mt-10 rounded-2xl border border-line p-5 text-sm text-mist">What a web page cannot do: control another computer's mouse or keyboard, lock the whole device, or view a screen without the student's permission.</p>
      </section>
      <footer className="border-t border-line py-8 text-center text-sm text-mist">Nigraan · Use only with your institution's monitoring policy and the users' knowledge.</footer>
    </div>
  );
}
