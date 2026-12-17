/* What people say, in one place above everyone. The newest line stays, quietly, for whoever was in another app,
   and a tap on it opens everything said since you came in. There the host can pin one message: it then stays on top for everyone. */
class Said {
  constructor(root, view) {
    this.root = root; this.view = view; this.box = root.querySelector('.said'); this.top = root.querySelector('.pinned'); this.past = []; this.sheet = null; this.host = false;
    this.box.setAttribute('role', 'log'); this.box.addEventListener('click', e => { if (e.target.closest('.line')) this.open(); });
    this.top.addEventListener('click', () => this.top.classList.toggle('whole'));
  }
  add(p, text, from) {
    const name = `<b style="--c:${p.colour}">${esc(p.you ? 'You' : p.name)}</b>`; this.keep({ html: `${name}<span>${esc(text)}</span>`, text });
    const line = make(`<button type="button" class="line"><span>${name} ${esc(text)}</span>${icon('more')}</button>`);
    this.slide(() => { this.box.append(line); this.box.classList.remove('quiet'); while (this.box.children.length > 2) this.box.firstElementChild.remove(); });
    if (from && !this.sheet && !still.matches) {               // it flies up from whoever said it
      const a = line.getBoundingClientRect(), b = this.root.getBoundingClientRect(), k = b.width / this.root.clientWidth || 1;
      const x = from.x - (a.left + a.width / 2 - b.left) / k, y = from.y - (a.top + a.height / 2 - b.top) / k;
      line.animate([{ transform: `translate(${x}px,${y}px) scale(.2)`, opacity: 0 }, { opacity: 1, offset: .35 }, { transform: 'none', opacity: 1 }], { duration: 440, easing: 'cubic-bezier(.3,1.2,.5,1)' });
    }
    clearTimeout(this.hush); this.hush = setTimeout(() => this.slide(() => { while (this.box.children.length > 1) this.box.firstElementChild.remove(); this.box.classList.add('quiet'); }), 7000);
  }
  /* Who came in, gathered in one line instead of one each. */
  came(name) {
    const last = this.past.at(-1), names = last?.names ? [...last.names, name] : [name], n = names.length; if (last?.names) { this.past.pop(); this.sheet?.querySelector('ol').lastElementChild.remove(); }
    const who = n === 1 ? esc(name) : n < 4 ? `${names.slice(0, -1).map(esc).join(', ')} and ${esc(name)}` : `${names.slice(0, 2).map(esc).join(', ')} and ${n - 2} more`;
    this.keep({ html: `${who} came in`, news: true, names });
  }

  /* One pinned message for the whole room (the host's note). An empty one takes it down. */
  pin(text) {
    this.note = text; this.top.hidden = !text; this.top.classList.remove('whole'); this.top.lastElementChild.textContent = text; this.root.classList.toggle('has-pin', !!text);
    this.sheet?.querySelectorAll('.pin').forEach(b => b.setAttribute('aria-pressed', b.dataset.text === text));
  }
  row(m) {
    const li = make(`<li class="${m.news ? 'news' : ''}">${m.html}</li>`); if (m.news || !this.host) return li;
    const b = make(`<button type="button" class="pin" aria-label="Pin this for everyone" aria-pressed="${m.text === this.note}">${icon('pin')}</button>`); b.dataset.text = m.text; li.append(b);
    b.addEventListener('click', () => { this.pin(m.text === this.note ? '' : m.text); sound.wake(); sound.pop(this.note ? 4 : 1); }); return li;
  }
  keep(m) { this.past.push(m); if (this.past.length > 100) this.past.shift(); if (this.sheet) { const list = this.sheet.querySelector('ol'); list.append(this.row(m)); list.scrollTop = list.scrollHeight; } }

  /* Change the lines, and let the ones that stay slide to their new place. */
  slide(change) {
    const old = [...this.box.children].map(l => [l, l.offsetTop]); change();
    if (!still.matches) for (const [l, y] of old) if (l.isConnected && l.offsetTop !== y) l.animate([{ transform: `translateY(${y - l.offsetTop}px)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
  open() {
    if (this.sheet) return; this.view.pause();
    this.sheet = make(`<div class="all"><ol tabindex="0" aria-label="Everything said here"></ol><button type="button" class="x" aria-label="Close the messages">${icon('close')}</button></div>`);
    const list = this.sheet.querySelector('ol'); list.append(...this.past.map(m => this.row(m))); this.sheet.querySelector('.x').addEventListener('click', () => this.close());
    this.root.append(this.sheet); this.root.classList.add('has-list'); list.scrollTop = list.scrollHeight;
  }
  close() { if (!this.sheet) return; this.sheet.remove(); this.sheet = null; this.root.classList.remove('has-list'); this.view.resume(); }
  clear() { clearTimeout(this.hush); this.close(); this.past = []; this.box.textContent = ''; this.pin(''); }
}
