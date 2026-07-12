import {
  fadeIn,
  fadeInUp,
  stagger,
  modalVariants,
  listRow,
  backdrop,
  pageTransition,
  hoverLift,
  magneticHover,
  gradientPan,
} from '../motion';

describe('motion variants', () => {
  it('fadeIn has hidden + visible states', () => {
    expect(fadeIn.hidden).toBeDefined();
    expect(fadeIn.visible).toBeDefined();
  });
  it('fadeInUp has hidden + visible states', () => {
    expect(fadeInUp.hidden).toBeDefined();
    expect(fadeInUp.visible).toBeDefined();
  });
  it('stagger container sets staggerChildren', () => {
    expect((stagger.container.visible as any).transition.staggerChildren).toBeGreaterThan(0);
  });
  it('modalVariants has enter and exit', () => {
    expect(modalVariants.hidden).toBeDefined();
    expect(modalVariants.visible).toBeDefined();
    expect(modalVariants.exit).toBeDefined();
  });
  it('listRow and pageTransition are exported', () => {
    expect(listRow.hidden).toBeDefined();
    expect(pageTransition.initial).toBeDefined();
  });
  it('backdrop has hidden/visible/exit', () => {
    expect(backdrop.hidden).toBeDefined();
    expect(backdrop.visible).toBeDefined();
    expect(backdrop.exit).toBeDefined();
  });
  it('keeps direct interaction feedback restrained', () => {
    expect((hoverLift as any).whileHover.y).toBeGreaterThanOrEqual(-2);
    expect((hoverLift as any).whileTap.scale).toBeGreaterThanOrEqual(0.98);
    expect((magneticHover as any).whileHover.y).toBeGreaterThanOrEqual(-2);
    expect((magneticHover as any).whileTap.scale).toBeGreaterThanOrEqual(0.98);
  });
  it('does not repeat decorative motion indefinitely', () => {
    expect((gradientPan as any).transition.repeat).not.toBe(Infinity);
  });
});
