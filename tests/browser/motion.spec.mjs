import { test, expect, visit, navigate, settled } from './fixtures.mjs';

test('fresh Home opens each title line once at the established slow timing', async ({ page }) => {
  await page.goto('/');
  await settled(page);
  const probe = await page.evaluate(() => window.__motionProbe);
  for (const [target, duration, delay] of [['first', 1800, 450], ['space', 2100, 550]]) {
    const calls = probe.calls.filter(call => call.target === target);
    expect(calls).toHaveLength(1);
    expect(calls[0].timing).toMatchObject({ duration, delay, fill: 'both' });
    expect(calls[0].pose.opacity).toBeCloseTo(0.45, 2);
  }
  await expect(page.locator('.nv-title-first')).toHaveCSS('opacity', '1');
  await expect(page.locator('.nv-titleblock h1 em')).toHaveCSS('translate', 'none');
  await navigate(page, 'Writing');
  await navigate(page, 'Home');
  const durations = await page.evaluate(() => window.__motionProbe.calls.filter(call => ['first', 'space'].includes(call.target)).map(call => call.timing.duration));
  expect(durations.filter(duration => duration === 1800 || duration === 2100)).toHaveLength(2);
});

test('both return lines are staged before paint and start before the slide finishes', async ({ page }) => {
  await visit(page);
  for (const name of ['Writing', 'Links', 'About']) {
    await navigate(page, name);
    await page.evaluate(() => { window.__motionProbe.calls = []; window.__motionProbe.frames = []; window.__motionProbe.recording = true; });
    await navigate(page, 'Home');
    const probe = await page.evaluate(() => { window.__motionProbe.recording = false; return window.__motionProbe; });
    const transition = probe.transitions.at(-1);
    // Fallback navigation is covered separately; do not mistake it for native transition evidence.
    expect(transition?.ready, 'this scenario requires native View Transitions').toBeGreaterThan(0);
    expect(probe.staged.prepared).toBe(true);
    expect(probe.staged.first.opacity).toBeCloseTo(0.45, 2);
    expect(probe.staged.first.translate).toBe('0px 12px');
    expect(probe.staged.space.translate).toBe('0px 8px');
    expect(probe.staged.space.rotate).toBe('-2deg');
    for (const [target, duration, delay] of [['first', 580, 110], ['space', 820, 190]]) {
      const calls = probe.calls.filter(call => call.target === target);
      expect(calls).toHaveLength(1);
      expect(calls[0].timing).toMatchObject({ duration, delay, fill: 'both' });
      expect(calls[0].time).toBeLessThan(transition.end);
    }
    const frames = probe.frames.filter(frame => frame.path === '/' && frame.space);
    expect(frames.length).toBeGreaterThan(3);
    const duringHandoff = frames.filter(frame => frame.time < transition.end);
    expect(duringHandoff.some(frame => frame.first.opacity > 0.46), 'Etalib’s must visibly progress during the handoff').toBe(true);
    expect(duringHandoff.some(frame => (Number.parseFloat(frame.space.translate.split(' ').at(-1)) || 0) < 7.9),
      'Space. must visibly progress before the handoff completes').toBe(true);
    for (const frame of frames) {
      expect(frame.title.blend).toBe('plus-lighter');
      expect(frame.grain.display).not.toBe('none');
      expect(frame.space.opacity).toBe(1);
    }
    // A normal pose followed by a lower pose would produce a positive Y jump.
    const ys = frames.map(frame => Number.parseFloat(frame.space.translate.split(' ').at(-1)) || 0);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeLessThan(0.5);
    await expect(page.locator('.nv-title-first')).toHaveCSS('opacity', '1');
    await expect(page.locator('.nv-titleblock h1 em')).toHaveCSS('rotate', 'none');
    expect(await page.locator('.nv-titleblock h1').evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  }
});

test('both root snapshots slide in tab order over the reused sky', async ({ page }) => {
  await visit(page);
  for (const [name, side] of [['About', 'Right'], ['Writing', 'Left'], ['Links', 'Right'], ['Home', 'Left']]) {
    const sky = await page.locator('.nv-sky img').evaluate(async image => { await image.decode(); return image.currentSrc; });
    await navigate(page, name);
    const transition = await page.evaluate(() => window.__motionProbe.transitions.at(-1));
    expect(transition?.ready).toBeGreaterThan(0);
    const root = transition.animations.filter(animation => animation.pseudo.endsWith('(root)'));
    const incoming = root.find(animation => animation.name === `astroSlideFrom${side}`);
    const outgoing = root.find(animation => animation.name === `astroSlideTo${side === 'Right' ? 'Left' : 'Right'}`);
    expect(incoming).toMatchObject({ pseudo: '::view-transition-new(root)', timing: { duration: 280 } });
    expect(outgoing).toMatchObject({ pseudo: '::view-transition-old(root)', timing: { duration: 280 } });
    expect(incoming.frames[0].transform).toMatch(side === 'Right' ? /^translate(?:X)?\(100%\)$/ : /^translate(?:X)?\(-100%\)$/);
    expect(outgoing.frames.at(-1).transform).toMatch(side === 'Right' ? /^translate(?:X)?\(-100%\)$/ : /^translate(?:X)?\(100%\)$/);
    expect(root.find(animation => animation.name === 'voyageFadeIn')?.timing).toMatchObject({ delay: 30, duration: 210 });
    expect(root.find(animation => animation.name === 'voyageFadeOut')?.timing).toMatchObject(
      ['About', 'Home'].includes(name) ? { delay: 40, duration: 200 } : { delay: 0, duration: 90 },
    );
    expect(transition.slideSky).toContain(sky);
    expect(await page.locator('html').evaluate(el => el.style.getPropertyValue('--voyage-slide-sky'))).toBe('');
  }
});

test('interior headings keep their separate staggered entrances', async ({ page }) => {
  await visit(page);
  for (const name of ['Writing', 'Links', 'About']) {
    await page.evaluate(() => { window.__motionProbe.calls = []; });
    await navigate(page, name);
    const calls = await page.evaluate(() => window.__motionProbe.calls);
    const heading = calls.filter(call => call.target === 'H1');
    const flourish = calls.filter(call => call.target === 'EM');
    expect(heading).toHaveLength(1);
    expect(flourish).toHaveLength(1);
    expect(heading[0].timing).toMatchObject({ duration: 580, delay: 110 });
    expect(flourish[0].timing).toMatchObject({ duration: 820, delay: 190 });
  }
});

test('category filter and sort transitions hold delayed cards hidden and do not replay loaded covers', async ({ page }) => {
  await visit(page);
  await page.locator('#nv-writing').evaluate(el => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
  // Wait for initially visible covers to decode and finish their one-shot reveal.
  await page.waitForFunction(() => {
    const visibleCovers = [...document.querySelectorAll('.nv-entry:not([hidden]) deferred-cover')].filter(dc => {
      const rect = dc.getBoundingClientRect();
      return rect.top < window.innerHeight + 350 && rect.bottom > 0;
    });
    return visibleCovers.length > 0 && visibleCovers.every(dc => {
      const img = dc.querySelector('img');
      return img && img.complete && img.naturalWidth > 0 && !dc.hasAttribute('data-loading') && !dc.hasAttribute('data-ready');
    });
  });

  await page.evaluate(() => {
    window.__filterProbe = { snapshots: [] };
    document.addEventListener('click', (event) => {
      if (!event.target.closest?.('.nv-filters button[data-category], .nv-order-options button[data-order]')) return;
      queueMicrotask(() => {
        const visible = [...document.querySelectorAll('.nv-entry:not([hidden])')];
        window.__filterProbe.snapshots.push(visible.map(entry => {
          const anim = entry.getAnimations()[0];
          const timing = anim?.effect?.getTiming();
          const dc = entry.querySelector('deferred-cover');
          const img = dc?.querySelector('img');
          const coverLoaded = Boolean(dc?.hasAttribute('data-loaded') && img?.complete && img?.naturalWidth > 0);
          return {
            id: entry.id,
            opacity: Number.parseFloat(getComputedStyle(entry).opacity),
            delay: timing?.delay ?? null,
            fill: timing?.fill ?? null,
            animCount: entry.getAnimations().length,
            coverLoaded,
            imgOpacity: img ? Number.parseFloat(getComputedStyle(img).opacity) : null,
            coverReplays: img ? img.getAnimations().filter(a => a.animationName === 'cover-reveal').length : 0,
          };
        }));
      });
    });
  });

  const waitCardsSettled = () => page.waitForFunction(() =>
    [...document.querySelectorAll('.nv-entry')].every(e => e.getAnimations().length === 0) &&
    [...document.querySelectorAll('.nv-entry:not([hidden]) deferred-cover')].every(dc => {
      const img = dc.querySelector('img');
      return !dc.hasAttribute('data-ready') && (!img || img.getAnimations().every(a => a.animationName !== 'cover-reveal'));
    })
  );

  // 1. Everything -> Life
  await page.locator('.nv-filters button[data-category="Life"]').click();
  await waitCardsSettled();

  // 2. Life -> Development (entering cards with delay > 0 must hold opacity 0 via fill: backwards)
  await page.locator('.nv-filters button[data-category="Development"]').click();
  const devSnap = await page.evaluate(() => window.__filterProbe.snapshots.at(-1));
  expect(devSnap.length).toBeGreaterThan(1);
  for (const card of devSnap) {
    expect(card.fill).toBe('backwards');
    if (card.delay > 0) expect(card.opacity).toBe(0);
    if (card.coverLoaded) {
      expect(card.coverReplays).toBe(0);
      expect(card.imgOpacity).toBe(1);
    }
  }
  await waitCardsSettled();

  // 3. Development -> Everything (newly entering cards stagger from 0ms without replaying loaded covers)
  await page.locator('.nv-filters button[data-category="All"]').click();
  const allSnap = await page.evaluate(() => window.__filterProbe.snapshots.at(-1));
  expect(allSnap.some(c => c.delay === 20 && c.opacity === 0)).toBe(true);
  for (const card of allSnap) {
    expect(card.fill).toBe('backwards');
    if (card.coverLoaded) {
      expect(card.coverReplays).toBe(0);
      expect(card.imgOpacity).toBe(1);
    }
  }
  await waitCardsSettled();

  // 4. Re-clicking already-active Everything does not restart animations
  await page.locator('.nv-filters button[data-category="All"]').click();
  const repeatSnap = await page.evaluate(() => window.__filterProbe.snapshots.at(-1));
  expect(repeatSnap.every(c => c.animCount === 0 && c.coverReplays === 0)).toBe(true);

  // 5. Reordering cards does not replay already-loaded covers
  await page.locator('.nv-order-menu summary').click();
  await page.locator('.nv-order-options [data-order="oldest"]').click();
  const orderSnap = await page.evaluate(() => window.__filterProbe.snapshots.at(-1));
  for (const card of orderSnap) {
    if (card.coverLoaded) {
      expect(card.coverReplays).toBe(0);
      expect(card.imgOpacity).toBe(1);
    }
  }
  await waitCardsSettled();
});
