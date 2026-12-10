import { useEffect, useState } from "react";
export const useReducedMotion = () => {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
};
export const MS = {
  title: "Abbaukinetik von Mikroplastik in Küstensedimenten der Nordsee",
  authors: "L. Berger, A. Okafor, J. Lindqvist",
};
