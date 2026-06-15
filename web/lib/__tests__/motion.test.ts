import { fadeInUp, stagger, modalVariants, listRow, pageTransition } from '../motion';

describe('motion variants', () => {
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
});
