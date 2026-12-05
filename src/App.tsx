import { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import Landing from "./pages/Landing";
import Teacher from "./pages/Teacher";
import Student from "./pages/Student";
import Demo from "./pages/Demo";

const currentRoute = () => window.location.hash.replace(/^#/, "") || "/";

export default function App() {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const onChange = () => {
      setRoute(currentRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const page =
    route === "/teacher" ? <Teacher /> : route === "/join" ? <Student /> : route === "/demo" ? <Demo /> : <Landing />;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        <motion.div key={route} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {page}
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}
