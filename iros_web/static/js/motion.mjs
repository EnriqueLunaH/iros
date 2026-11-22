const gsap = window.gsap;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const active = new Set();

// Finish the visual effect immediately when the OS preference changes.
reducedMotion.addEventListener('change', event => {
  if (event.matches) active.forEach(timeline => timeline.progress(1));
});

export function animate(build) {
  if (!gsap || reducedMotion.matches) return;
  const timeline = gsap.timeline({
    paused: true,
    defaults: { ease: 'power2.out', overwrite: 'auto' },
    onComplete() { active.delete(this); },
    onInterrupt() { active.delete(this); },
  });
  build(timeline);
  active.add(timeline);
  timeline.play();
}

export function reveal(targets, { x = 0, y = 10, scale = 1, opacity = .72, duration = .26, stagger = 0 } = {}) {
  if (!targets || targets.length === 0) return;
  animate(timeline => timeline.fromTo(targets, { x, y, scale, opacity }, {
    x: 0, y: 0, scale: 1, opacity: 1, duration, stagger, clearProps: 'transform,opacity',
  }));
}

export function emphasize(element) {
  reveal(element, { y: 0, scale: 1.06, opacity: .85, duration: .2 });
}

export function revealOnScroll(groups, { scroller, layout } = {}) {
  const plugin = window.ScrollTrigger;
  if (!gsap || !plugin) return;
  gsap.registerPlugin(plugin);
  const revealed = new WeakSet();
  const media = gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    for (const { trigger, targets, stagger } of groups) {
      if (!trigger || !targets.length || revealed.has(trigger)) continue;
      const enter = () => {
        if (revealed.has(trigger) || reducedMotion.matches) return;
        revealed.add(trigger);
        reveal(targets, { stagger, duration: .32 });
      };
      plugin.create({ trigger, scroller, start: 'top 90%', once: true, onEnter: enter, onEnterBack: enter });
    }

    // Accordions and checkout steps can resize the content without a viewport resize.
    let frame;
    const observer = new ResizeObserver(() => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; plugin.refresh(); });
    });
    observer.observe(layout);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  });
  return () => media.revert();
}
