import { describe, expect, it } from 'vitest';
import { cleanOcrText } from './imageOcr';

describe('cleanOcrText', () => {
  it('fixes oven temperatures misread as copyright symbols', () => {
    expect(cleanOcrText('Preheat oven to 180© and bake for 20 mins')).toBe(
      'Preheat oven to 180°C and bake for 20 mins',
    );
  });

  it('converts leading symbol bullet misreads into clean dashes and strips noise lines', () => {
    const noisy = `
      |
      © 200g plain flour
      ® 2 eggs
      ~~~
      l
      § 300ml milk
    `;
    expect(cleanOcrText(noisy)).toBe('- 200g plain flour\n- 2 eggs\n- 300ml milk');
  });

  it('removes stray inline copyright/trademark/pipe artifacts', () => {
    expect(cleanOcrText('Stir in the | butter © and ™ salt')).toBe('Stir in the butter and salt');
  });
});
