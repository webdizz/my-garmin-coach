import { isPickOptionId } from '../pick-id';

// Synthetic ids only. Explore keys come from the static catalogue, template keys are made up.
describe('isPickOptionId', () => {
  it('accepts rest and a known explore key', () => {
    expect(isPickOptionId('rest')).toBe(true);
    expect(isPickOptionId('run-tempo')).toBe(true);
  });

  it('rejects null, empty text and free-text manual sessions', () => {
    expect(isPickOptionId(null)).toBe(false);
    expect(isPickOptionId('')).toBe(false);
    expect(isPickOptionId('Easy long run with the dog')).toBe(false);
    expect(isPickOptionId('Rest')).toBe(false);
  });

  it('accepts a template key: family|intensity|bucket|teLabel', () => {
    expect(isPickOptionId('run|easy|medium|AEROBIC_BASE')).toBe(true);
    expect(isPickOptionId('strength|hard|long|ANAEROBIC')).toBe(true);
  });

  it('needs a non-empty family, teLabel and each of the four parts', () => {
    expect(isPickOptionId('|easy|medium|AEROBIC_BASE')).toBe(false);
    expect(isPickOptionId('run|easy|medium|')).toBe(false);
    expect(isPickOptionId('run|easy||AEROBIC_BASE')).toBe(false);
    expect(isPickOptionId('run||medium|AEROBIC_BASE')).toBe(false);
    expect(isPickOptionId('|||')).toBe(false);
  });

  it('accepts multi-character family, bucket and teLabel parts', () => {
    expect(isPickOptionId('mobility|moderate|short|TEMPO_CHECK')).toBe(true);
    expect(isPickOptionId('ride|hard|medium|LACTATE')).toBe(true);
  });

  it('needs the intensity to be easy, moderate or hard', () => {
    expect(isPickOptionId('run|rest|medium|AEROBIC_BASE')).toBe(false);
    expect(isPickOptionId('run|Easy|medium|AEROBIC_BASE')).toBe(false);
    expect(isPickOptionId('run|easyx|medium|AEROBIC_BASE')).toBe(false);
  });

  it('rejects extra pipe-separated segments', () => {
    expect(isPickOptionId('run|easy|medium|AEROBIC_BASE|extra')).toBe(false);
    expect(isPickOptionId('run|easy|medium|AEROBIC|BASE')).toBe(false);
  });

  it('rejects a key with pipes inside a part', () => {
    expect(isPickOptionId('ru|n|easy|medium|AEROBIC_BASE')).toBe(false);
  });
});
