(() => {
  const actualTargets = new WeakMap();
  let nextId = 0;
  let armed = null;
  let masked = [];
  const textTypes = new Set(['text', 'search', 'url', 'tel', 'email', 'password']);
  const idOf = node => {
    if (!actualTargets.has(node)) actualTargets.set(node, ++nextId);
    return actualTargets.get(node);
  };
  const select = (css, testId) => {
    try {
      const nodes = css != null
        ? document.querySelectorAll(css)
        : [...document.querySelectorAll('[data-testid]')].filter(e => e.getAttribute('data-testid') === testId);
      if (nodes.length > 1) return {state: 'STRICT_LOCATOR'};
      if (nodes.length === 0) return {state: 'NOT_FOUND'};
      return {state: 'READY', node: nodes[0]};
    } catch {
      return {state: 'INVALID_SELECTOR'};
    }
  };
  const rect = node => {
    const r = node.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height];
  };
  const visible = node => {
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return node.isConnected && box.width > 0 && box.height > 0 &&
      style.visibility === 'visible' && style.display !== 'none';
  };
  const enabled = node => !node.matches(':disabled') && !node.closest('[inert]') &&
    !node.closest('[aria-disabled="true" i]');
  const editable = node => (node instanceof HTMLTextAreaElement ||
    (node instanceof HTMLInputElement && textTypes.has(node.type))) &&
    !node.readOnly && node.getAttribute('aria-readonly') !== 'true';
  const matchPoint = (node, x, y) => {
    const hit = document.elementFromPoint(x, y);
    return hit != null && (hit === node || node.contains(hit));
  };
  const point = node => {
    for (const r of node.getClientRects()) {
      const left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth);
      const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
      if (right - left < 1 || bottom - top < 1) continue;
      for (const [hx, hy] of [[.5, .5], [.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
        const x = Math.floor(left + (right - left) * hx);
        const y = Math.floor(top + (bottom - top) * hy);
        if (matchPoint(node, x, y)) return {x, y};
      }
    }
    return null;
  };
  const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < .1);
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  // Register at document start in the isolated world, before the page's own handlers.
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    window.addEventListener(type, event => {
      if (!armed || armed.received || !event.isTrusted) return;
      // Once one event is blocked, block the rest of the gesture too.
      if (armed.blocked || !armed.node.isConnected || !event.composedPath().includes(armed.node) ||
          !enabled(armed.node) || !matchPoint(armed.node, event.clientX, event.clientY)) {
        armed.blocked = true;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      armed.started = true;
      if (type === 'click') {
        armed.received = true;
        globalThis.pwbReceipt?.(String(armed.id));
      }
    }, {capture: true, passive: false});
  }
  globalThis.pwb = async ({op, css, testId, value, expected, id, x, y, secrets}) => {
    if (op === 'receipt') {
      // If the very first event was blocked, the page saw no part of the press and it is safe to try again.
      const state = armed?.blocked ? (armed.started ? 'WRONG_RECIPIENT_BLOCKED' : 'NOT_DELIVERED') : armed?.received ? 'READY' : 'NO_RECEIPT';
      armed = null;
      return {state};
    }
    if (op === 'unmask') {
      for (const [node, original] of masked) node.style.cssText = original;
      masked = [];
      return {state: 'READY'};
    }
    if (op === 'mask') {
      const nodes = new Set(), roots = [];
      const echoes = node => secrets.some(secret => node.textContent.includes(secret));
      const scan = root => {
        if (root.documentElement?.style) roots.push(root.documentElement);
        if (root.host && echoes(root) && ![...root.children].some(echoes)) nodes.add(root.host);
        for (const node of root.querySelectorAll('*')) {
          if (node.matches('input,textarea,[contenteditable],[data-pwb-mask]')) nodes.add(node);
          else if (!node.matches('html,head,head *,script,style') && echoes(node) && ![...node.children].some(echoes)) nodes.add(node);
          if (node.shadowRoot) scan(node.shadowRoot);
          if (node.matches('iframe,frame')) {
            if (node.contentDocument) scan(node.contentDocument); else if (secrets.length) nodes.add(node);
          }
        }
      };
      scan(document);
      masked = [...new Set([...nodes, ...roots])].filter(node => node?.style).map(node => [node, node.style.cssText]);
      // Glyphs can overhang the area Chromium repaints. A new layer redraws each document in full.
      for (const root of roots) root.style.setProperty('will-change', 'opacity', 'important');
      for (const node of nodes) {
        if (!node?.style) continue;
        for (const [k, v] of [['transition', 'none'], ['animation', 'none'], ['opacity', '0']]) node.style.setProperty(k, v, 'important');
      }
      await frame(); await frame();
      return {state: 'READY'};
    }
    const result = select(css, testId);
    if (!result.node) return result;
    const node = result.node;
    const nodeId = idOf(node);
    if (op === 'readText') return {state: 'READY', id: nodeId, value: node.textContent ?? ''};
    if (op === 'expectVisibleText') {
      if (!visible(node)) return {state: 'NOT_VISIBLE'};
      return {state: node.innerText === expected ? 'READY' : 'ASSERTION_MISMATCH', id: nodeId};
    }
    if (op === 'expectValue') {
      return {state: node.value === expected ? 'READY' : 'ASSERTION_MISMATCH', id: nodeId};
    }
    if (!visible(node)) return {state: 'NOT_VISIBLE'};
    if (!enabled(node)) return {state: 'NOT_ENABLED'};
    if (op === 'fillReady' || op === 'focus' || op === 'filled') {
      if (!editable(node)) return {state: 'NOT_EDITABLE'};
      if (op === 'focus') {
        if (id !== nodeId) return {state: 'REPLACED'};
        node.focus({preventScroll: true});
        node.select();
        if (document.activeElement !== node || !node.isConnected) return {state: 'LOST_FOCUS'};
      }
      if (op === 'filled') {
        await frame();
        if (!node.isConnected || id !== nodeId || node.value !== value) return {state: 'FILL_MISMATCH'};
      }
      return {state: 'READY', id: nodeId};
    }
    if (op === 'arm') {
      if (id !== nodeId || !matchPoint(node, x, y)) return {state: 'REPLACED_OR_INTERCEPTED'};
      armed = {node, id, received: false, blocked: false, started: false};
      return {state: 'READY', id: nodeId};
    }
    node.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'});
    await frame();
    const first = rect(node);
    await frame();
    const current = select(css, testId);
    if (current.node !== node) return {state: current.state === 'STRICT_LOCATOR' ? current.state : 'REPLACED'};
    if (!same(first, rect(node))) return {state: 'MOVING'};
    const hit = point(node);
    return hit ? {state: 'READY', id: nodeId, ...hit} : {state: 'INTERCEPTED'};
  };
})()
