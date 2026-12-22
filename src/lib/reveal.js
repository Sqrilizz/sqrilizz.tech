const revealElements = document.querySelectorAll(".reveal");

if (revealElements.length > 0) {
  const supportsScrollTimeline =
    typeof CSS !== "undefined" &&
    CSS.supports?.("animation-timeline: view()");

  if (!supportsScrollTimeline) {
    document.documentElement.classList.add("reveal-io");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    revealElements.forEach((element) => observer.observe(element));
  }
}
