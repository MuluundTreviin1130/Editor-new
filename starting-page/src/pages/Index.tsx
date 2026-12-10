import Header from "@/components/four/Header";
import Hero from "@/components/four/Hero";
import Problem from "@/components/four/Problem";
import Usp from "@/components/four/Usp";
import Demos from "@/components/four/Demos";
import Features from "@/components/four/Features";
import { Faq, Closing, Footer, Workflow, Integrations } from "@/components/four/More";

const Index = () => (
  <div className="fourwriting min-h-dvh bg-background font-sans text-foreground">
    <Header />
    <main id="main-content" tabIndex={-1}>
      <Hero />
      <Problem />
      <Usp />
      <Demos />
      <Features />
      <Integrations />
      <Workflow />
      <Faq />
      <Closing />
    </main>
    <Footer />
  </div>
);
export default Index;
